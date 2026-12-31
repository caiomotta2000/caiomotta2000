/* Mesada v2.3.1: pacote de sons.
 * Rodar da raiz: node tests/mesada-sounds.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log("ok -", name); }
const tick = () => new Promise(resolve => setImmediate(resolve));

function loadModule() {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler("mesada/js/sounds.js"), sandbox);
  return sandbox.Sounds;
}

function fakeAudio(initialState = "suspended") {
  const stats = { contexts: 0, resumes: 0, oscillators: [], gains: [], compressors: 0, filters: 0 };
  class FakeAudioContext {
    constructor() {
      stats.contexts++;
      this.state = initialState;
      this.currentTime = 10;
      this.destination = {};
    }
    async resume() { stats.resumes++; this.state = "running"; }
    createOscillator() {
      const osc = {
        type: "", frequency: { value: 0, setValueAtTime(v) { this.value = v; } },
        startedAt: null, stoppedAt: null,
        connect() {}, start(t) { this.startedAt = t; }, stop(t) { this.stoppedAt = t; }
      };
      stats.oscillators.push(osc);
      return osc;
    }
    createGain() {
      const gain = {
        values: [],
        gain: {
          value: 1,
          setValueAtTime: v => gain.values.push(v),
          setTargetAtTime: v => gain.values.push(v),
          cancelScheduledValues: () => {},
          exponentialRampToValueAtTime: v => gain.values.push(v)
        },
        connect() {}
      };
      stats.gains.push(gain);
      return gain;
    }
    createBiquadFilter() { stats.filters++; return { type: "", frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; }
    createDynamicsCompressor() {
      stats.compressors++;
      return { threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, connect() {} };
    }
  }
  return { FakeAudioContext, stats };
}

function fakeDocument() {
  const listeners = {};
  return {
    listeners, visibilityState: 'visible',
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    fire(type) { (listeners[type] || []).forEach(fn => fn({ type })); }
  };
}

(async () => {
  const Sounds = loadModule();

  await test("sem atualização/gesto não cria contexto nem toca", async () => {
    const { FakeAudioContext, stats } = fakeAudio();
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc });
    sound.arm(doc);
    assert.strictEqual(stats.contexts, 0);
    assert.strictEqual(stats.oscillators.length, 0);
    assert.deepStrictEqual(Object.keys(doc.listeners).sort(), ["keydown", "pointerdown", "touchend", "visibilitychange"]);
  });

  await test("banner antes do gesto fica pendente e toca uma vez no primeiro gesto", async () => {
    const { FakeAudioContext, stats } = fakeAudio("suspended");
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc });
    sound.arm(doc);
    assert.strictEqual(sound.notifyVisible(), false);
    assert.strictEqual(sound.state().updatePending, true);
    assert.strictEqual(stats.oscillators.length, 0);
    doc.fire("pointerdown");
    await tick();
    assert.strictEqual(stats.oscillators.length, 2, "duas notas");
    assert.ok(Math.abs(stats.oscillators[0].frequency.value - 659.25) < 4); assert.ok(Math.abs(stats.oscillators[1].frequency.value - 880) < 5);
    assert.ok(stats.oscillators[1].stoppedAt - stats.oscillators[0].startedAt < 1, "duração < 1s");
    assert.ok(Math.max(...stats.gains.flatMap(g => g.values)) <= 0.07, "volume baixo");
    sound.notifyVisible();
    doc.fire("pointerdown");
    await tick();
    assert.strictEqual(stats.oscillators.length, 2, "não repete");
  });

  await test("gesto antes desbloqueia sem som; banner depois toca ao exibir", async () => {
    const { FakeAudioContext, stats } = fakeAudio("suspended");
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc });
    sound.arm(doc);
    doc.fire("touchend");
    await tick();
    assert.strictEqual(stats.contexts, 1);
    assert.strictEqual(stats.oscillators.length, 0, "desbloquear não toca");
    assert.strictEqual(sound.notifyVisible(), true);
    assert.strictEqual(stats.oscillators.length, 2);
    assert.strictEqual(sound.notifyVisible(), false);
    assert.strictEqual(stats.oscillators.length, 2);
  });

  await test("banner escondido antes do gesto não toca depois", async () => {
    const { FakeAudioContext, stats } = fakeAudio("suspended");
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc });
    sound.arm(doc);
    sound.notifyVisible();
    sound.hide();
    doc.fire("keydown");
    await tick();
    assert.strictEqual(stats.oscillators.length, 0);
  });

  await test("sem WebAudio ou com erro no construtor não quebra", async () => {
    const doc = fakeDocument();
    const unsupported = Sounds.create({ document: doc });
    unsupported.arm(doc);
    assert.strictEqual(unsupported.notifyVisible(), false);
    doc.fire("pointerdown");
    assert.strictEqual(unsupported.state().contextState, "unsupported");

    class BrokenAudioContext { constructor() { throw new Error("blocked"); } }
    const broken = Sounds.create({ AudioContext: BrokenAudioContext, document: doc });
    broken.arm(doc);
    assert.strictEqual(broken.notifyVisible(), false);
    doc.fire("pointerdown");
    await tick();
    assert.strictEqual(broken.state().updatePlayed, false);
  });

  await test("app arma o som, deduplica banner e mantém textos PT/EN", async () => {
    const app = ler("mesada/js/app.js");
    assert.ok(app.includes("Sounds.arm(document)"));
    assert.ok(app.includes("document.querySelector('.update-banner')"));
    assert.ok(app.includes("Sounds.notifyVisible()"));
    assert.ok(app.includes("reg.waiting && navigator.serviceWorker.controller"));
    assert.ok(app.includes("b.setAttribute('aria-live', 'polite')"));
    const i18n = ler("mesada/js/i18n.js");
    assert.ok(i18n.includes("updateAvailable: 'Nova versão disponível! Toque para atualizar.'"));
    assert.ok(i18n.includes("updateAvailable: 'New version available! Tap to update.'"));
  });

  await test("versão 2.3.1, cache, assets e réplica amigo sincronizados", async () => {
    for (const root of ["mesada", "mesada/amigo"]) {
      assert.ok(ler(`${root}/js/version.js`).includes("APP_VERSION = '2.3.1'"), root);
      assert.ok(ler(`${root}/js/version.js`).includes("version: '2.3.1'"), root);
      assert.ok(ler(`${root}/CHANGELOG.md`).includes("## v2.3.1"), root);
      assert.ok(ler(`${root}/README.md`).includes("v2.3.1"), root);
      assert.ok(ler(`${root}/index.html`).includes('src="js/sounds.js"'), root);
      assert.ok(ler(`${root}/sw.js`).includes("'./js/sounds.js'"), root);
    }
    assert.ok(ler("mesada/sw.js").includes("mesada-lili-v2.3.1"));
    assert.ok(ler("mesada/amigo/sw.js").includes("mesada-amigo-v2.3.1"));
    for (const f of ["index.html", "js/app.js", "js/ui.js", "js/i18n.js", "js/sounds.js", "js/version.js", "CHANGELOG.md", "README.md"])
      assert.strictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " igual nos dois");
    for (const f of ["js/store.js", "js/sync.js", "sw.js"])
      assert.notStrictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " segue diferente");
  });


  await test("catálogo completo, curto, suave e com limiter", async () => {
    const names = ["update","success","transfer","money","goal","medal","choreSent","choreApproved","bankLock","bankRedeem","interest","wishReady","correct","wrong","error"];
    assert.deepStrictEqual(Object.keys(Sounds.CATALOG).sort(), names.slice().sort());
    for (const name of names) {
      const cue = Sounds.CATALOG[name];
      const end = Math.max(...cue.notes.map(n => n[1] + n[2]));
      assert.ok(end <= 1.1, name + " curto");
      assert.ok(cue.notes.every(n => n[3] <= 0.06 && ["sine","triangle"].includes(n[4])), name + " suave");
    }
    const { FakeAudioContext, stats } = fakeAudio("running");
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: fakeDocument() });
    assert.strictEqual(sound.audition("medal"), true);
    assert.strictEqual(stats.compressors, 1, "master limiter");
  });

  await test("dedupe por prioridade e cooldown por cue", async () => {
    let t = 1000;
    const { FakeAudioContext, stats } = fakeAudio("running");
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: fakeDocument(), now: () => t });
    assert.strictEqual(sound.play("success"), true);
    const afterSuccess = stats.oscillators.length;
    assert.strictEqual(sound.play("error"), false, "menor prioridade na janela é suprimido");
    assert.strictEqual(stats.oscillators.length, afterSuccess);
    assert.strictEqual(sound.play("medal"), true, "maior prioridade substitui");
    t += 1000;
    assert.strictEqual(sound.play("medal"), false, "cooldown da medalha");
    t += 600;
    assert.strictEqual(sound.play("medal"), true);
  });

  await test("mudo local persistido silencia tudo, inclusive atualização", async () => {
    const data = {};
    const localStorage = { getItem: k => data[k] ?? null, setItem: (k,v) => { data[k] = v; } };
    const { FakeAudioContext, stats } = fakeAudio("running");
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc, localStorage });
    assert.strictEqual(sound.isEnabled(), true, "ligado por padrão");
    sound.arm(doc); doc.fire("pointerdown"); await tick();
    sound.setEnabled(false);
    assert.strictEqual(data[Sounds.STORAGE_KEY], "off");
    assert.strictEqual(sound.play("medal"), false);
    assert.strictEqual(sound.notifyVisible(), false);
    assert.strictEqual(stats.oscillators.length, 0);
    const again = Sounds.create({ AudioContext: FakeAudioContext, document: doc, localStorage });
    assert.strictEqual(again.isEnabled(), false, "persiste no aparelho");
    again.setEnabled(true);
    assert.strictEqual(data[Sounds.STORAGE_KEY], "on");
  });

  await test("mapa de eventos no app e interruptor na área do pai", async () => {
    const app = ler("mesada/js/app.js"), ui = ler("mesada/js/ui.js"), i18n = ler("mesada/js/i18n.js");
    for (const token of ["snd('money')","snd('transfer')","snd('bankLock')","snd('bankRedeem')","snd('interest')","snd('choreSent')","'choreApproved'","snd('medal')","'correct'","'wrong'","snd('wishReady')","celebrate(T('goalBoughtDone'), 'goal')"])
      assert.ok(app.includes(token), token);
    assert.ok(ui.includes("g.Sounds.play('error')"), "toast de erro");
    assert.ok(app.includes('id="sounds-enabled"') && app.includes("Sounds.setEnabled"));
    assert.ok(app.includes('id="music-enabled"') && app.includes("Sounds.setMusicEnabled") && app.includes("setMusicScene"));
    assert.ok(i18n.includes("sounds: 'Sons'") && i18n.includes("sounds: 'Sounds'"));
    assert.ok(i18n.includes("music: 'Música de fundo'") && i18n.includes("music: 'Background music'"));
    assert.ok(!ler("mesada/js/logic.js").includes("Sounds"), "regra/saldo sem som");
    assert.ok(!ler("mesada/js/store.js").includes("sounds:v1"), "sem schema/sync da família");
  });


  await test("música só após gesto, scheduler único, pai/oculto pausam e retomam", async () => {
    const { FakeAudioContext, stats } = fakeAudio("suspended");
    const doc = fakeDocument();
    const timers = new Map(); let nextTimer = 1;
    const env = { AudioContext: FakeAudioContext, document: doc,
      setInterval: fn => { const id = nextTimer++; timers.set(id, fn); return id; },
      clearInterval: id => timers.delete(id),
      setTimeout: fn => { fn(); return 1; } };
    const sound = Sounds.create(env);
    sound.arm(doc);
    sound.setMusicScene("kid");
    assert.strictEqual(sound.musicState().playing, false, "sem autoplay");
    assert.strictEqual(stats.contexts, 0);
    doc.fire("pointerdown"); await tick();
    assert.strictEqual(sound.musicState().playing, true);
    assert.strictEqual(timers.size, 1, "um scheduler");
    const voices = stats.oscillators.length;
    sound.setMusicScene("kid"); sound.setMusicScene("kid");
    assert.strictEqual(timers.size, 1, "render/navegação não duplica");
    assert.strictEqual(stats.oscillators.length, voices, "sem reiniciar a cada render");
    sound.setMusicScene("parent");
    assert.strictEqual(sound.musicState().playing, false);
    assert.strictEqual(timers.size, 0);
    sound.setMusicScene("kid");
    assert.strictEqual(sound.musicState().playing, true, "retoma na criança");
    doc.visibilityState = "hidden"; doc.fire("visibilitychange");
    assert.strictEqual(sound.musicState().playing, false, "oculto pausa");
    doc.visibilityState = "visible"; doc.fire("visibilitychange");
    assert.strictEqual(sound.musicState().playing, true, "visível retoma");
    sound.pauseMusic();
    assert.strictEqual(sound.musicState().playing, false);
    assert.strictEqual(timers.size, 0, "cleanup do scheduler");
  });

  await test("Sons e Música são toggles independentes e persistidos", async () => {
    const data = {};
    const localStorage = { getItem: k => data[k] ?? null, setItem: (k,v) => { data[k] = v; } };
    const { FakeAudioContext } = fakeAudio("running");
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc, localStorage,
      setInterval: () => 1, clearInterval: () => {}, setTimeout: fn => { fn(); return 1; } });
    sound.arm(doc); doc.fire("pointerdown"); await tick(); sound.setMusicScene("kid");
    assert.strictEqual(sound.musicState().playing, true);
    sound.setEnabled(false);
    assert.strictEqual(sound.play("medal"), false, "efeitos desligados");
    assert.strictEqual(sound.musicState().playing, true, "música continua");
    sound.setMusicEnabled(false);
    assert.strictEqual(sound.musicState().playing, false);
    assert.strictEqual(data[Sounds.MUSIC_STORAGE_KEY], "off");
    sound.setEnabled(true);
    assert.strictEqual(sound.play("success"), true, "efeitos voltam sem música");
    assert.strictEqual(sound.musicState().playing, false);
  });

  await test("ducking reduz a música em som importante", async () => {
    const { FakeAudioContext, stats } = fakeAudio("running");
    const doc = fakeDocument();
    const sound = Sounds.create({ AudioContext: FakeAudioContext, document: doc,
      setInterval: () => 1, clearInterval: () => {}, setTimeout: fn => { fn(); return 1; } });
    sound.arm(doc); doc.fire("pointerdown"); await tick(); sound.setMusicScene("kid");
    const musicGain = stats.gains[1];
    assert.ok(musicGain.values.includes(0.16), "fade-in até volume baixo");
    assert.strictEqual(sound.play("medal"), true);
    assert.ok(musicGain.values.some(v => Math.abs(v - 0.0512) < 0.0001), "ducking");
    assert.ok(stats.filters > 0, "pad filtrado soft/glass");
  });

  console.log(`\n${passed} testes ok`);
})().catch(err => { console.error(err); process.exit(1); });
