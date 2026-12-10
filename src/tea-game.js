import { t } from "./i18n.js?v=20261210-skytea9";

/*
 * 点茶 / whisking tea.
 *
 * A compact three-stop timing game played on the tea table in 凌云阁. The
 * meter travels back and forth; stop it at the right point for water, whisking
 * and pouring. The result is a grade, a short tea-master response and a codex
 * note. It is deliberately keyboard / touch friendly and pauses the walk while
 * the panel is open (same contract as the codex and quiz panels).
 */

const STAGES = [
  {
    name: "tea.stage.water",
    hint: "tea.hint.water",
    speed: 0.58,
    zone: 0.19,
  },
  {
    name: "tea.stage.whisk",
    hint: "tea.hint.whisk",
    speed: 1.02,
    zone: 0.16,
  },
  {
    name: "tea.stage.pour",
    hint: "tea.hint.pour",
    speed: 0.78,
    zone: 0.18,
  },
];

export class TeaGame {
  constructor({ ui, quest, audio, onStart, onFinish, onClose }) {
    this.ui = ui;
    this.quest = quest;
    this.audio = audio;
    this.onStart = onStart;
    this.onFinish = onFinish;
    this.onClose = onClose;
    this.open = false;
    this.running = false;
    this.finished = false;
    this.stage = 0;
    this.pos = 0;
    this.dir = 1;
    this.zone = { center: 0.5, width: 0.18 };
    this.scores = [];
    this.raf = 0;
    this.last = 0;
    this.timer = 0;

    this.panel = document.getElementById("teaPanel");
    this.el = {
      title: document.getElementById("teaTitle"),
      intro: document.getElementById("teaIntro"),
      stageWrap: document.getElementById("teaStageWrap"),
      stageName: document.getElementById("teaStageName"),
      stageHint: document.getElementById("teaStageHint"),
      meter: document.getElementById("teaMeter"),
      zone: document.getElementById("teaZone"),
      needle: document.getElementById("teaNeedle"),
      readout: document.getElementById("teaReadout"),
      steps: document.getElementById("teaSteps"),
      start: document.getElementById("teaStartBtn"),
      stop: document.getElementById("teaStopBtn"),
      replay: document.getElementById("teaReplayBtn"),
      done: document.getElementById("teaDoneBtn"),
      result: document.getElementById("teaResult"),
      visual: document.getElementById("teaVisual"),
      close: document.getElementById("teaClose"),
    };

    this.el.steps.innerHTML = "";
    this.stepEls = STAGES.map(() => {
      const s = document.createElement("span");
      s.className = "tea-step";
      this.el.steps.appendChild(s);
      return s;
    });

    this.el.start.addEventListener("click", () => this.begin());
    this.el.stop.addEventListener("click", () => this.stop());
    this.el.replay.addEventListener("click", () => this.begin());
    this.el.done.addEventListener("click", () => this.close());
    this.el.close.addEventListener("click", () => this.close());
    this.el.meter.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (this.running) this.stop();
    });

    window.addEventListener("keydown", (e) => {
      if (!this.open) return;
      if (e.code === "Escape") {
        this.close();
        return;
      }
      if (e.code !== "Space" && e.code !== "Enter") return;
      e.preventDefault();
      if (this.running) this.stop();
      else if (!this.el.start.hidden) this.begin();
    });
  }

  openPanel() {
    if (this.open) return;
    this.open = true;
    this.finished = false;
    this.running = false;
    this.stage = 0;
    this.scores = [];
    this.stopLoop();
    clearTimeout(this.timer);
    this.panel.hidden = false;
    this.el.title.textContent = t("ui.teaTitle");
    this.el.intro.hidden = false;
    this.el.intro.textContent = t("tea.intro");
    this.el.start.hidden = false;
    this.el.start.textContent = t("tea.start");
    this.el.stop.hidden = true;
    this.el.replay.hidden = true;
    this.el.done.hidden = true;
    this.el.result.hidden = true;
    this.el.stageWrap.hidden = true;
    this.el.visual.classList.remove("brewing", "done");
    this.stepEls.forEach((el) => { el.className = "tea-step"; });
    this.ui.openPanel(this.panel);
    document.exitPointerLock?.();
    this.onStart?.();
  }

  begin() {
    if (!this.open) return;
    this.finished = false;
    this.running = true;
    this.stage = 0;
    this.scores = [];
    this.el.intro.hidden = true;
    this.el.start.hidden = true;
    this.el.stop.hidden = false;
    this.el.replay.hidden = true;
    this.el.done.hidden = true;
    this.el.result.hidden = true;
    this.el.stageWrap.hidden = false;
    this.audio?.chime?.();
    this.el.visual.classList.add("brewing");
    this.el.visual.classList.remove("done");
    this.el.zone.style.opacity = "1";
    this.el.needle.style.opacity = "1";
    this.renderStage();
  }

  renderStage() {
    const stage = STAGES[this.stage];
    this.zone = {
      center: 0.24 + Math.random() * 0.52,
      width: stage.zone,
    };
    this.pos = 0.035;
    this.dir = 1;
    this.el.stageName.textContent = t(stage.name);
    this.el.stageHint.textContent = t(stage.hint);
    this.el.zone.style.left = `${(this.zone.center - this.zone.width / 2) * 100}%`;
    this.el.zone.style.width = `${this.zone.width * 100}%`;
    this.el.zone.style.opacity = "1";
    this.el.needle.style.opacity = "1";
    this.el.needle.style.left = `${this.pos * 100}%`;
    this.el.readout.className = "tea-readout";
    this.el.readout.textContent = t("tea.stageProgress", { n: this.stage + 1, m: STAGES.length });
    this.stepEls.forEach((el, i) => {
      el.className = `tea-step${i < this.stage ? " done" : i === this.stage ? " on" : ""}`;
    });
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }

  tick(now) {
    if (!this.running || !this.open || this.panel.hidden) {
      if (this.panel.hidden) { this.open = false; this.running = false; this.stopLoop(); }
      return;
    }
    const dt = Math.min(0.045, (now - this.last) / 1000);
    this.last = now;
    const stage = STAGES[this.stage];
    this.pos += this.dir * stage.speed * dt;
    if (this.pos >= 1) { this.pos = 1; this.dir = -1; }
    else if (this.pos <= 0) { this.pos = 0; this.dir = 1; }
    this.el.needle.style.left = `${this.pos * 100}%`;
    this.raf = requestAnimationFrame((next) => this.tick(next));
  }

  stopLoop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.stopLoop();
    const distance = Math.abs(this.pos - this.zone.center);
    const half = this.zone.width / 2;
    let score = 0;
    let key = "tea.miss";
    let grade = "miss";
    if (distance <= half * 0.62) {
      score = 100;
      key = "tea.perfect";
      grade = "perfect";
    } else if (distance <= half) {
      score = 70;
      key = "tea.good";
      grade = "good";
    }
    this.audio?.click?.();
    this.scores.push(score);
    this.el.needle.style.left = `${this.pos * 100}%`;
    this.el.readout.className = `tea-readout ${grade}`;
    this.el.readout.textContent = `${t(key)} · ${score}`;
    this.el.stop.hidden = true;
    this.timer = setTimeout(() => {
      if (!this.open || this.panel.hidden) return;
      if (this.stage < STAGES.length - 1) {
        this.stage++;
        this.renderStage();
        this.el.stop.hidden = false;
        this.running = true;
      } else {
        this.finish();
      }
    }, 720);
  }

  finish() {
    this.running = false;
    this.finished = true;
    this.stopLoop();
    const total = this.scores.reduce((a, b) => a + b, 0);
    const gradeKey = total >= 240 ? "tea.grade.spring" : total >= 140 ? "tea.grade.fragrant" : "tea.grade.try";
    this.el.stageWrap.hidden = false;
    this.el.stageName.textContent = t("tea.doneName");
    this.el.stageHint.textContent = `+${total}`;
    this.el.zone.style.opacity = "0";
    this.el.needle.style.opacity = "0";
    this.el.readout.className = "tea-readout perfect";
    this.el.readout.textContent = t("tea.score", { score: total });
    this.el.result.hidden = false;
    this.el.result.textContent = t("tea.result", { grade: t(gradeKey), score: total });
    this.el.stop.hidden = true;
    this.el.replay.hidden = false;
    this.el.done.hidden = false;
    this.el.replay.textContent = t("tea.replay");
    this.el.done.textContent = t("tea.close");
    this.el.visual.classList.remove("brewing");
    this.el.visual.classList.add("done");
    this.quest?.addEntry("tea");
    this.audio?.chime?.();
    this.onFinish?.({ score: total, grade: gradeKey, scores: [...this.scores] });
  }

  close() {
    const wasFinished = this.finished;
    this.open = false;
    this.running = false;
    this.finished = false;
    this.stopLoop();
    clearTimeout(this.timer);
    this.panel.hidden = true;
    if (this.ui.panel === this.panel) this.ui.closePanels();
    if (wasFinished) this.onClose?.();
  }
}
