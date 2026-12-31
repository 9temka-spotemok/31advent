(() => {
  "use strict";

  const { getState } = window.AdventCalendar;
  const online = document.documentElement.hasAttribute("data-server");
  const preview = document.documentElement.hasAttribute("data-preview");
  const year = 2026;
  const storageKey = "winter-advent-" + year;
  const select = selector => document.querySelector(selector);
  const group = select(".times");
  const dialog = select("dialog");
  const present = select(".present");
  const back = select(".action");
  const template = select("#slot");
  const speech = select("#speech");
  const stage = select(".stage");
  const conversation = select("#conversation");
  const toGift = select(".to-gift");
  const later = select(".later");
  const certificate = select(".certificate");
  const openLetter = select(".open-letter");
  const letter = select("#letter");
  const letterBody = select("#letter-body");
  const letterScroll = select(".letter-scroll");
  const letterNext = select(".letter-next");
  const letterBack = select(".letter-back");
  const answers = select(".answers");
  const messy = select(".messy");
  const until = select("#until");
  const timer = select(".timer");
  const numbers = timer.querySelectorAll("b");
  const plurals = new Intl.PluralRules("ru-RU");
  const units = [
    { one: "день", few: "дня", many: "дней" },
    { one: "час", few: "часа", many: "часов" },
    { one: "минута", few: "минуты", many: "минут" },
    { one: "секунда", few: "секунды", many: "секунд" }
  ];
  const dateFormat = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", day: "numeric", month: "long"
  });
  const timeFormat = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const statuses = {
    locked: { icon: "#lock", label: "Узнать, сколько осталось ждать" },
    ready: { icon: "#unlock", label: "Узнать подсказку к подарку" },
    opened: { icon: "#check", label: "Подарок открыт. Посмотреть снова" }
  };

  let hints = online ? [] : window.AdventHints;

  function readOpened() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  const opened = new Set(online || preview ? [] : readOpened());
  // Все три появления чашки используют одну встроенную иллюстрацию.
  const cupIndex = 1;
  const calendarCup = select(".cup").cloneNode();
  calendarCup.className = "calendar-cup";
  stage.append(calendarCup);
  const giftCup = calendarCup.cloneNode();
  giftCup.className = "gift-cup";
  giftCup.alt = "";
  present.append(giftCup);
  let selected = null;
  let activeGift = null;
  const slots = getState(new Date(), year).times.map((moment, index) => {
    const button = template.content.querySelector("button").cloneNode(true);
    const date = dateFormat.format(moment);
    const time = timeFormat.format(moment);
    button.querySelector("time").dateTime = moment.toISOString();
    button.querySelector(".date").textContent = date;
    button.querySelector(".time").textContent = time;
    button.addEventListener("click", () => chooseTime(index));
    group.append(button);
    return { button, date, time, moment };
  });

  function paintTimer(seconds) {
    const days = Math.floor(seconds / 86400);
    const values = [
      days, Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60
    ];
    numbers.forEach((element, index) => {
      const i = index + (days ? 0 : 1);
      const value = String(values[i]).padStart(2, "0");
      const unit = units[i][plurals.select(values[i])];
      if (element.textContent !== value) element.textContent = value;
      if (element.nextSibling.data !== unit) element.nextSibling.data = unit;
    });
  }

  function paintButton({ button, date, time }, index, available) {
    const status = index >= available ? "locked" : opened.has(index) ? "opened" : "ready";
    button.classList.toggle("chosen", index === selected);
    if (status === "locked") button.removeAttribute("aria-expanded");
    else button.setAttribute("aria-expanded", String(!conversation.hidden && index === selected));
    if (button.dataset.status === status) return;
    button.dataset.status = status;
    button.querySelector(".status use").setAttribute("href", statuses[status].icon);
    button.setAttribute("aria-label", date + ", " + time + " по Москве. " + statuses[status].label);
    button.setAttribute("aria-controls", status === "locked" ? "speech" : "conversation");
  }

  // Для сайта время устройства не влияет ни на обратный отсчёт, ни на доступ.
  let serverEpoch = null;
  let nextSync = 0;
  let requestNumber = 0;
  let saving = false;
  let syncFailed = false;
  const clock = () => serverEpoch === null ? new Date() : new Date(serverEpoch + performance.now());

  async function sync(index) {
    if (!online || saving) return;
    const opening = index !== undefined;
    const request = ++requestNumber;
    nextSync = Infinity;
    if (opening) {
      saving = true;
      present.setAttribute("aria-busy", "true");
    }
    try {
      const options = { cache: "no-store", signal: AbortSignal.timeout(8000) };
      if (opening) {
        options.method = "POST";
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify({ index });
      }
      const response = await fetch(opening ? "/api/open" : "/api/state", options);
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      // Запоздалый опрос не должен отменять более новое открытие.
      if (request !== requestNumber) return;
      const sample = performance.now();
      serverEpoch = data.now - sample;
      hints = data.hints;
      opened.clear();
      data.opened.forEach(i => opened.add(i));
      if (data.certificate && data.letter) {
        if (!certificate.childElementCount) certificate.innerHTML = data.certificate;
        if (!letterBody.childElementCount) letterBody.innerHTML = data.letter;
      } else {
        if (letter.open) letter.close();
        if (dialog.open && !certificate.hidden) dialog.close();
        certificate.replaceChildren();
        letterBody.replaceChildren();
      }
      const untilNext = slots[data.available] ? slots[data.available].moment - data.now : Infinity;
      nextSync = sample + Math.min(15000, untilNext);
      syncFailed = false;
      if (dialog.open && !present.disabled && opened.has(activeGift)) {
        revealGift(activeGift, !opening || activeGift !== index);
      }
    } catch {
      if (request !== requestNumber) return;
      syncFailed = true;
      nextSync = performance.now() + 3000;
      if (opening && dialog.open && activeGift === index) {
        select("#message").textContent = "Нажми ещё раз";
      }
    } finally {
      if (opening) {
        saving = false;
        present.removeAttribute("aria-busy");
      }
      update();
    }
  }

  function getDisplayState(now) {
    if (online) {
      const next = slots[hints.length]?.moment;
      const seconds = next ? Math.max(0, Math.ceil((next - now) / 1000)) : 0;
      return { next, seconds, available: hints.length };
    }
    const state = getState(now, year);
    if (!preview) return state;
    return {
      available: slots.length,
      next: now < state.end ? state.end : null,
      seconds: Math.max(0, Math.ceil((state.end - now) / 1000))
    };
  }

  function chooseTime(index) {
    const now = clock();
    if (index >= getDisplayState(now).available) {
      // Повторное нажатие возвращает отсчёт до ближайшего подарка.
      conversation.hidden = true;
      selected = selected === index ? null : index;
      update(now);
      return;
    }
    if (!conversation.hidden && selected === index) {
      leaveHint();
      return;
    }

    selected = index;
    if (online && opened.has(index)) {
      showGift();
      return;
    }
    const hint = hints[index];
    const isQuestion = index === 0;
    toGift.hidden = isQuestion;
    toGift.textContent = hint.certificate ? "Забрать сертификат" : "К подарку";
    later.hidden = !hint.certificate;
    answers.hidden = !isQuestion;
    conversation.classList.remove("retry");
    conversation.classList.toggle("tea", Boolean(hint.cup));
    toGift.setAttribute("aria-describedby", hint.cup ? "cup-hint" : "clock-hint candle-hint");
    select(".clock-line").textContent = hint.clock ?? "";
    select(".candle-line").textContent = hint.candle ?? "";
    select(".cup-line").textContent = hint.cup ?? "";
    conversation.hidden = false;
    update(now);
    // При смене времени реплики снова появляются по очереди.
    for (const animation of conversation.getAnimations({ subtree: true })) {
      if (animation.animationName === "speak") animation.currentTime = 0;
    }
    (isQuestion ? messy : toGift).focus({ preventScroll: true });
    if (stage.getBoundingClientRect().top < 0) stage.scrollIntoView({ block: "start" });
  }

  function leaveHint() {
    const slot = slots[selected];
    conversation.hidden = true;
    selected = null;
    update();
    slot.button.focus({ preventScroll: true });
  }

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !conversation.hidden) leaveHint();
  });
  select(".tidy").addEventListener("click", () => {
    conversation.classList.add("retry");
    select(".candle-line").textContent = "У меня только для грязнульки подарок";
  });
  messy.addEventListener("click", showGift);
  toGift.addEventListener("click", showGift);
  later.addEventListener("click", leaveHint);

  function showGift() {
    const index = selected;
    leaveHint();
    if (index >= getDisplayState(clock()).available) return;
    activeGift = index;
    present.disabled = false;
    giftCup.hidden = true;
    certificate.hidden = true;
    openLetter.hidden = true;
    dialog.classList.remove("replay");
    dialog.classList.toggle("finale", Boolean(hints[index].certificate));
    back.removeAttribute("aria-describedby");
    present.onclick = () => openGift(index);
    select("#message").textContent = "Нажми на подарок";
    dialog.showModal();
    if (online && opened.has(index)) revealGift(index, true);
  }

  function openGift(index) {
    if (online) return sync(index);
    if (!opened.has(index)) {
      opened.add(index);
      try {
        if (!preview) localStorage.setItem(storageKey, JSON.stringify([...opened]));
      } catch {
        // Без доступа к хранилищу отметки останутся до перезагрузки.
      }
    }
    update();
    revealGift(index);
  }

  function revealGift(index, replay = false) {
    dialog.classList.toggle("replay", replay);
    present.disabled = true;
    giftCup.hidden = index !== cupIndex;
    certificate.hidden = !hints[index].certificate;
    openLetter.hidden = certificate.hidden || !letterBody.childElementCount;
    if (!certificate.hidden) back.setAttribute("aria-describedby", certificate.id);
    select("#message").textContent = index === slots.length - 1 ? "С Новым годом!" : "Подарок открыт!";
    (openLetter.hidden ? back : openLetter).focus({ preventScroll: true });
  }

  openLetter.addEventListener("click", () => {
    letter.showModal();
    letterScroll.scrollTo({ top: 0, behavior: "instant" });
  });
  letterNext.addEventListener("click", () => {
    letterScroll.scrollBy(0, letterScroll.clientHeight * .82);
  });
  new IntersectionObserver(([entry]) => {
    letterNext.hidden = entry.isIntersecting;
  }, { root: letterScroll, rootMargin: "0px 0px -48px" }).observe(letterBack);
  select(".letter-close").addEventListener("click", () => letter.close());
  letterBack.addEventListener("click", () => {
    letter.close();
    dialog.close();
  });
  letter.addEventListener("click", event => {
    if (event.target === letter) letter.close();
  });

  back.addEventListener("click", () => dialog.close());
  select(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });

  function update(now = clock()) {
    const { available, next, seconds } = getDisplayState(now);
    const cupSpeaking = !conversation.hidden && selected === cupIndex;
    calendarCup.hidden = cupSpeaking || cupIndex >= available || !opened.has(cupIndex);
    const choice = conversation.hidden ? slots[selected] : null;
    const waiting = choice && now < choice.moment;
    const complete = available === slots.length && slots.every((_, i) => opened.has(i));
    let line = "Какой подарок откроем?\nВыбери время!";
    let caption = available === 0 ? "До первого подарка" : "До следующего подарка";
    if (complete) {
      line = "Откроем ещё раз?\nВыбери время!";
    } else if (preview) {
      line = "Выбери любой подарок!\nВсе пять доступны.";
    } else if (waiting) {
      line = "Этот подарок откроется\n" + choice.date + " в " + choice.time + "!";
      caption = "До открытия";
    } else if (choice) {
      line = "Пора! Нажми на " + choice.time + "\nза " + choice.date + ".";
    } else if (available > 0 && next && slots.slice(0, available).every((_, i) => opened.has(i))) {
      line = "Откроем другой подарок?\nВыбери время!";
    }
    if (preview) caption = "До Нового года";
    if (!next) caption = complete ? "Все подарки открыты" : "Все подарки доступны";
    const loading = online && serverEpoch === null;
    if (loading) {
      caption = "До первого подарка";
      line = syncFailed ? "Нет связи с замком.\nПробуем ещё раз…" : "Сверяем время с замком…";
    }

    if (speech.textContent !== line) speech.textContent = line;
    if (until.textContent !== caption) until.textContent = caption;
    timer.hidden = loading || !next;
    select(".greeting").hidden = !!next;
    if (next && !loading) paintTimer(waiting ? Math.ceil((choice.moment - now) / 1000) : seconds);
    slots.forEach((slot, i) => paintButton(slot, i, available));
  }

  window.addEventListener("storage", event => {
    if (online || preview || event.key !== storageKey) return;
    readOpened().forEach(index => opened.add(index));
    update();
  });
  function refresh() {
    if (online) sync();
    else update();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("pageshow", refresh);
  if (online) window.addEventListener("focus", refresh);
  function tick() {
    const now = clock();
    update(now);
    if (online && !document.hidden && performance.now() >= nextSync) sync();
    setTimeout(tick, 1000 - now.getMilliseconds());
  }
  tick();

  const snow = select(".snow");
  for (let i = 0; i < 44; i++) {
    const flake = document.createElement("i");
    flake.style.left = Math.random() * 100 + "%";
    flake.style.width = 1.5 + Math.random() * 3 + "px";
    flake.style.animationDuration = 11 + Math.random() * 15 + "s";
    flake.style.animationDelay = -26 * Math.random() + "s";
    snow.append(flake);
  }

  const magic = select(".magic");
  for (let i = 0; i < 26; i++) {
    const spark = document.createElement("i");
    const angle = (i / 25 - .5) * 2.85;
    const distance = 38 + i * 31 % 43;
    spark.style.setProperty("--x", Math.sin(angle) * distance + "cqw");
    spark.style.setProperty("--y", -Math.cos(angle) * distance + "cqw");
    spark.style.setProperty("--size", 1.6 + (i * 13 % 6) + "cqw");
    spark.style.animationDelay = .08 + (i * 19 % 48) / 100 + "s";
    magic.append(spark);
  }
})();
