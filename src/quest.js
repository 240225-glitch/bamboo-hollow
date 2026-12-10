import { t, getLang } from "./i18n.js?v=20261210-skytea8";

const ENTRY_ORDER = [
  "bamboo", "panda", "monkey", "koi", "house", "firecracker", "lantern", "lacquer", "cellar", "stars", "constellations", "qixi", "tea", "sky", "seasons", "moon", "wish", "lift", "heaven", "teaMaster", "starKeeper", "nian", "achievement",
];

const QUIZ = [
  {
    zh: {
      q: "竹子属于哪一类植物？",
      options: ["禾本科草本", "乔木", "蕨类植物"],
      hint: "它的茎是中空的，地下还有竹鞭。",
    },
    en: {
      q: "What kind of plant is bamboo?",
      options: ["A grass (Poaceae)", "A tree", "A fern"],
      hint: "Its stem is hollow, and it spreads by underground rhizomes.",
    },
    correct: 0,
  },
  {
    zh: {
      q: "大熊猫前掌上帮助它握住竹竿的结构，被称为什么？",
      options: ["伪拇指", "爪垫", "骨刺"],
      hint: "它并不是真正的手指，而是一块特化的腕骨。",
    },
    en: {
      q: "What is the panda's extra gripping structure called?",
      options: ["A pseudo-thumb", "A paw pad", "A bone spur"],
      hint: "It is a modified wrist bone, not a real finger.",
    },
    correct: 0,
  },
  {
    zh: {
      q: "传统木构建筑主要靠什么连接梁柱？",
      options: ["榫卯", "水泥", "铁钉"],
      hint: "凸出的“榫”插进凹下的“卯”。",
    },
    en: {
      q: "How are beams joined in traditional timber frames?",
      options: ["Mortise and tenon", "Cement", "Iron nails"],
      hint: "A protruding tenon fits into a cut mortise.",
    },
    correct: 0,
  },
];

export class Quest {
  constructor({ ui, audio, onSolve, onChange }) {
    this.ui = ui;
    this.audio = audio;
    this.onSolve = onSolve;
    this.onChange = onChange;

    this.slips = new Set();
    this.entries = new Set();
    this.solved = false;
    this.quizIndex = 0;
    this.lock = false;

    this.el = {
      codexPanel: document.getElementById("codexPanel"),
      codexList: document.getElementById("codexList"),
      codexProgress: document.getElementById("codexProgress"),
      quizPanel: document.getElementById("quizPanel"),
      quizProgress: document.getElementById("quizProgress"),
      quizQuestion: document.getElementById("quizQuestion"),
      quizOptions: document.getElementById("quizOptions"),
      quizFeedback: document.getElementById("quizFeedback"),
    };
  }

  get slipCount() { return this.slips.size; }
  get isReady() { return this.slips.size >= 3; }

  hasSlip(id) { return this.slips.has(id); }

  /** Restore a saved run before the world starts. */
  restore(progress) {
    if (!progress) return;
    this.slips = new Set(progress.slips || []);
    this.entries = new Set(progress.entries || []);
    this.solved = !!progress.solved;
  }

  snapshot() {
    return {
      entries: [...this.entries],
      slips: [...this.slips],
      solved: this.solved,
    };
  }

  changed() {
    this.onChange?.(this.snapshot());
  }

  addEntry(id) {
    if (this.entries.has(id)) return false;
    this.entries.add(id);
    if (this.el.codexPanel && !this.el.codexPanel.hidden) this.renderCodex();
    this.changed();
    return true;
  }

  collectSlip(id, entryId) {
    if (this.slips.has(id)) return false;
    this.slips.add(id);
    if (entryId) this.addEntry(entryId);
    this.ui.toast(t("ui.slipFound", { n: this.slips.size }), 2.8);
    if (this.slips.size === 3) {
      setTimeout(() => this.ui.toast(t("ui.slipReady"), 4.2), 1800);
    }
    this.changed();
    return true;
  }

  openCodex() {
    this.renderCodex();
    this.ui.openPanel(this.el.codexPanel);
    document.exitPointerLock?.();
  }

  renderCodex() {
    const lang = getLang();
    const list = this.el.codexList;
    if (this.el.codexProgress) {
      this.el.codexProgress.textContent = t("ui.codexProgress", {
        n: this.entries.size,
        m: ENTRY_ORDER.length,
        s: this.slips.size,
      });
    }
    list.innerHTML = "";
    for (const id of ENTRY_ORDER) {
      const found = this.entries.has(id);
      const item = document.createElement("div");
      item.className = "codex-item" + (found ? "" : " locked");
      const h = document.createElement("h4");
      const p = document.createElement("p");
      if (found) {
        h.textContent = t(`codex.${id}.title`);
        p.textContent = t(`codex.${id}.text`);
      } else {
        h.textContent = lang === "zh" ? "？？？" : "???";
        p.textContent = lang === "zh" ? "尚未发现。" : "Undiscovered.";
      }
      item.append(h, p);
      list.appendChild(item);
    }
  }

  openQuiz() {
    if (this.solved) return;
    if (!this.isReady) {
      this.ui.toast(t("ui.quizNeed", { n: 3 - this.slips.size }), 3);
      return;
    }
    this.quizIndex = 0;
    this.lock = false;
    this.renderQuiz();
    this.ui.openPanel(this.el.quizPanel);
    document.exitPointerLock?.();
  }

  renderQuiz() {
    const lang = getLang();
    const item = QUIZ[this.quizIndex];
    const data = item[lang] || item.zh;
    this.el.quizProgress.textContent = `${this.quizIndex + 1} / ${QUIZ.length}`;
    this.el.quizQuestion.textContent = data.q;
    this.el.quizFeedback.textContent = "";
    this.el.quizOptions.innerHTML = "";
    data.options.forEach((opt, i) => {
      const b = document.createElement("button");
      b.className = "quiz-opt";
      b.textContent = `${i + 1}.  ${opt}`;
      b.addEventListener("click", () => this.answer(i));
      this.el.quizOptions.appendChild(b);
    });
  }

  answer(i) {
    if (this.lock || this.solved) return;
    const item = QUIZ[this.quizIndex];
    const lang = getLang();
    const data = item[lang] || item.zh;
    const buttons = [...this.el.quizOptions.children];
    if (i < 0 || i >= buttons.length) return;

    if (i === item.correct) {
      this.lock = true;
      buttons[i].classList.add("correct");
      this.el.quizFeedback.textContent = t("ui.quizCorrect");
      this.audio?.chime();
      setTimeout(() => {
        this.quizIndex++;
        this.lock = false;
        if (this.quizIndex >= QUIZ.length) this.solve();
        else this.renderQuiz();
      }, 750);
    } else {
      buttons[i].classList.add("wrong");
      this.el.quizFeedback.textContent = t("ui.quizWrong", { hint: data.hint });
      setTimeout(() => buttons[i]?.classList.remove("wrong"), 800);
    }
  }

  solve() {
    this.solved = true;
    this.addEntry("achievement");
    this.ui.closePanels();
    this.ui.toast(t("ui.quizDone"), 3);
    this.onSolve?.();
    this.changed();
  }

  setLang() {
    if (this.el.codexPanel && !this.el.codexPanel.hidden) this.renderCodex();
    if (this.el.quizPanel && !this.el.quizPanel.hidden) this.renderQuiz();
  }
}
