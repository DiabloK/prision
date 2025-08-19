import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { Settings, Swords, Shield, Bot, User, BarChart3, History, RotateCcw, X } from 'lucide-react';

// =================================================================================
// TIPOS E CONSTANTES
// =================================================================================

type Move = "C" | "D"; // Cooperar / Desertar
type Round = {
  round: number;
  player: Move;
  cpu: Move;
  payoffPlayer: number;
  payoffCpu: number;
  note?: string;
};

type PayoffMatrix = { R: number; T: number; S: number; P: number; };
const DEFAULT_MATRIX: PayoffMatrix = { R: 3, T: 5, S: 0, P: 1 };
const ROUNDS_TOTAL = 10;

const difficultyLabels = [
  { key: "easy", label: "Fácil (Aleatório)" },
  { key: "normal", label: "Normal (Tit-for-Tat)" },
  { key: "hard", label: "Difícil (Grim Trigger)" },
  { key: "ruthless", label: "Implacável (Explorador)" },
  { key: "expert", label: "Expert (Pavlov)" },
] as const;
type DifficultyKey = typeof difficultyLabels[number]["key"];

type Theme = "dark" | "light" | "blue";
const themes: { key: Theme, label: string }[] = [
    { key: 'dark', label: 'Escuro' },
    { key: 'light', label: 'Claro' },
    { key: 'blue', label: 'Azul' },
];

// =================================================================================
// LÓGICA DO JOGO (Sem alterações visuais)
// =================================================================================

const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error("Falha ao salvar", e); } };
const load = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };

function payoff(matrix: PayoffMatrix, a: Move, b: Move): [number, number] {
  if (a === "C" && b === "C") return [matrix.R, matrix.R];
  if (a === "D" && b === "C") return [matrix.T, matrix.S];
  if (a === "C" && b === "D") return [matrix.S, matrix.T];
  return [matrix.P, matrix.P];
}

function cpuEasy(): { move: Move; note?: string } { const pC = 0.6; const move: Move = Math.random() < pC ? "C" : "D"; return { move, note: `Aleatório pC=${pC}` }; }
function cpuNormal(history: Round[]): { move: Move; note?: string } { if (history.length === 0) return { move: "C", note: "TFT começa com C" }; const last = history[history.length - 1]; const forgive = Math.random() < 0.1; const move: Move = last.player === "D" ? (forgive ? "C" : "D") : "C"; return { move, note: forgive ? "perdoou" : "espelhou" }; }
function cpuHard(history: Round[], triggeredRef: { current: boolean }): { move: Move; note?: string } { if (!triggeredRef.current && history.some((r) => r.player === "D")) { triggeredRef.current = true; } const move: Move = triggeredRef.current ? "D" : "C"; return { move, note: triggeredRef.current ? "trigger ativado!" : "calmo" }; }
function rollingRate(history: Round[], field: "player" | "cpu", n = 3): number { const lastN = history.slice(-n); if (lastN.length === 0) return 0.5; const coop = lastN.filter((r) => r[field] === "C").length; return coop / lastN.length; }
function cpuRuthless(history: Round[]): { move: Move; note?: string } { if (history.length < 2) return { move: "D", note: "sondando" }; const pr = rollingRate(history, "player", 3); if (pr > 0.6) return { move: "D", note: `explorando pC3=${(pr * 100).toFixed(0)}%` }; const last = history[history.length - 1]; return { move: last.player, note: "espelhando" }; }
function cpuExpert(history: Round[], matrix: PayoffMatrix): { move: Move; note?: string } { if (history.length === 0) return { move: "C", note: "início amigável" }; const last = history[history.length - 1]; const [, lastPayC] = payoff(matrix, last.player, last.cpu); const cpuDidWell = lastPayC >= matrix.R; const pavlovMove: Move = cpuDidWell ? last.cpu : (last.cpu === "C" ? "D" : "C"); return { move: pavlovMove, note: `Pavlov (${cpuDidWell ? 'ganhou, repete' : 'perdeu, troca'})` }; }

// =================================================================================
// COMPONENTES DA UI
// =================================================================================

const Card: React.FC<{ title: string; icon: React.ReactNode; children: React.ReactNode; className?: string; }> = ({ title, icon, children, className = '' }) => (
  <div className={`bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-lg backdrop-blur-sm ${className}`}>
    <div className="flex items-center gap-3 p-4 border-b border-[var(--color-border)]">
      {icon}
      <h2 className="font-bold text-lg text-[var(--color-text-header)]">{title}</h2>
    </div>
    <div className="p-4">{children}</div>
  </div>
);

const ScoreboardCard: React.FC<{ scores: { player: number; cpu: number }; status: string; gameOver: boolean; }> = ({ scores, status, gameOver }) => (
    <div className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-lg backdrop-blur-sm p-4 text-center flex flex-col justify-between h-full">
        <div>
            <h2 className="font-bold text-lg text-[var(--color-text-header)] mb-3">Placar</h2>
            <div className="grid grid-cols-2 gap-4">
                <div className="bg-emerald-500/10 rounded-lg p-3"><div className="text-[var(--color-text-body)] text-sm flex items-center justify-center gap-2"><User size={16} /> Você</div><div className="text-3xl font-bold text-emerald-400">{scores.player}</div></div>
                <div className="bg-rose-500/10 rounded-lg p-3"><div className="text-[var(--color-text-body)] text-sm flex items-center justify-center gap-2"><Bot size={16} /> CPU</div><div className="text-3xl font-bold text-rose-400">{scores.cpu}</div></div>
            </div>
        </div>
        <div className="mt-4 h-10 flex flex-col justify-center items-center">
             <p className="text-sm text-[var(--color-text-muted)] italic">{status}</p>
            {gameOver && (<p className="font-semibold text-lg animate-pulse text-[var(--color-text-header)]">{scores.player > scores.cpu ? "Você Venceu! 🎉" : scores.player < scores.cpu ? "CPU Venceu! 🤖" : "Empate! 🤝"}</p>)}
        </div>
    </div>
);

const PlayerActions: React.FC<{ onPlay: (move: Move) => void; onReset: () => void; locked: boolean; gameOver: boolean; }> = ({ onPlay, onReset, locked, gameOver }) => (
  <div className="flex flex-col sm:flex-row items-center justify-center gap-4 p-4 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-lg backdrop-blur-sm">
    <button 
      disabled={locked || gameOver} 
      onClick={() => onPlay("C")} 
      className="w-full sm:w-auto flex-1 flex items-center justify-center gap-3 px-6 py-3 rounded-xl text-white font-bold text-lg shadow-md hover:shadow-lg disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none transition-all transform hover:-translate-y-0.5"
      style={{
        background: `linear-gradient(135deg, var(--color-button-cooperate), var(--color-button-cooperate-hover))`,
      }}
      onMouseEnter={(e) => {
        if (!locked && !gameOver) {
          e.currentTarget.style.background = `linear-gradient(135deg, var(--color-button-cooperate-hover), var(--color-button-cooperate))`;
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = `linear-gradient(135deg, var(--color-button-cooperate), var(--color-button-cooperate-hover))`;
      }}
    >
      <Shield /> Cooperar
    </button>
    <button 
      disabled={locked || gameOver} 
      onClick={() => onPlay("D")} 
      className="w-full sm:w-auto flex-1 flex items-center justify-center gap-3 px-6 py-3 rounded-xl text-white font-bold text-lg shadow-md hover:shadow-lg disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none transition-all transform hover:-translate-y-0.5"
      style={{
        background: `linear-gradient(135deg, var(--color-button-betray), var(--color-button-betray-hover))`,
      }}
      onMouseEnter={(e) => {
        if (!locked && !gameOver) {
          e.currentTarget.style.background = `linear-gradient(135deg, var(--color-button-betray-hover), var(--color-button-betray))`;
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = `linear-gradient(135deg, var(--color-button-betray), var(--color-button-betray-hover))`;
      }}
    >
      <Swords /> Trair
    </button>
    <button 
      onClick={onReset} 
      className="w-full sm:w-auto flex items-center justify-center gap-3 px-6 py-3 rounded-xl text-white font-bold text-lg shadow-md hover:shadow-lg transition-all transform hover:-translate-y-0.5"
      style={{
        background: `linear-gradient(135deg, var(--color-button-reset), var(--color-button-reset-hover))`,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = `linear-gradient(135deg, var(--color-button-reset-hover), var(--color-button-reset))`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = `linear-gradient(135deg, var(--color-button-reset), var(--color-button-reset-hover))`;
      }}
    >
      <RotateCcw /> Novo Jogo
    </button>
  </div>
);

const HistoryTable: React.FC<{ history: Round[] }> = ({ history }) => (
    <Card title="Histórico" icon={<History className="text-[var(--color-accent)]" />} className="col-span-1 md:col-span-2">
        <div className="max-h-72 overflow-y-auto pr-2">
            <table className="w-full text-sm text-left"><thead className="text-[var(--color-text-body)] sticky top-0 bg-[var(--color-bg-card)] backdrop-blur-sm"><tr><th className="p-2">#</th><th className="p-2">Você</th><th className="p-2">CPU</th><th className="p-2">Seu Ganho</th><th className="p-2">Ganho CPU</th><th className="p-2">Notas</th></tr></thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                    {history.slice().reverse().map((r) => (<tr key={r.round} className="hover:bg-white/5"><td className="p-2 font-mono text-[var(--color-text-muted)]">{r.round}</td><td className={`p-2 font-bold ${r.player === 'C' ? 'text-emerald-400' : 'text-rose-400'}`}>{r.player}</td><td className={`p-2 font-bold ${r.cpu === 'C' ? 'text-emerald-400' : 'text-rose-400'}`}>{r.cpu}</td><td className="p-2 text-[var(--color-text-header)]">+{r.payoffPlayer}</td><td className="p-2 text-[var(--color-text-header)]">+{r.payoffCpu}</td><td className="p-2 text-xs text-[var(--color-text-muted)] italic">{r.note}</td></tr>))}
                </tbody>
            </table>
        </div>
    </Card>
);

const CumulativeChart: React.FC<{ chartData: { round: number; Jogador: number; CPU: number }[] }> = ({ chartData }) => (
    <Card title="Placar Cumulativo" icon={<BarChart3 className="text-[var(--color-accent)]" />} className="col-span-1 md:col-span-3">
        <div className="h-64 sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 5, right: 20, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="round" stroke="var(--color-text-body)" />
                    <YAxis stroke="var(--color-text-body)" />
                    <Tooltip contentStyle={{ backgroundColor: "var(--color-bg-card)", borderColor: "var(--color-border)", borderRadius: "0.5rem" }} labelStyle={{ color: "var(--color-text-header)" }} />
                    <Legend />
                    <Line type="monotone" dataKey="Jogador" stroke="#34d399" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="CPU" stroke="#f43f5e" strokeWidth={2} dot={false} />
                </LineChart>
            </ResponsiveContainer>
        </div>
    </Card>
);

const SettingsModal: React.FC<{ isOpen: boolean; onClose: () => void; difficulty: DifficultyKey; setDifficulty: (d: DifficultyKey) => void; theme: Theme; setTheme: (t: Theme) => void; disabled: boolean; }> = ({ isOpen, onClose, difficulty, setDifficulty, theme, setTheme, disabled }) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={onClose}>
            <div className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-2xl w-full max-w-md m-4" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between p-4 border-b border-[var(--color-border)]">
                    <h2 className="font-bold text-lg text-[var(--color-text-header)] flex items-center gap-2"><Settings className="text-[var(--color-accent)]" /> Configurações</h2>
                    <button 
                        onClick={onClose} 
                        className="p-2 rounded-lg transition-all duration-200 hover:scale-105"
                        style={{ 
                            backgroundColor: 'var(--color-button-icon-bg)',
                            color: 'var(--color-button-icon-text)'
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = 'var(--color-button-icon-hover-bg)';
                            e.currentTarget.style.color = 'var(--color-button-icon-hover-text)';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor = 'var(--color-button-icon-bg)';
                            e.currentTarget.style.color = 'var(--color-button-icon-text)';
                        }}
                    >
                        <X />
                    </button>
                </div>
                <div className="p-6 space-y-6">
                    <div>
                        <label className="text-sm font-medium text-[var(--color-text-header)]">Dificuldade da CPU</label>
                        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as DifficultyKey)} disabled={disabled} className="mt-1 w-full rounded-lg p-2 transition disabled:opacity-50 focus:ring-2 focus:ring-[var(--color-accent)] focus:border-[var(--color-accent)]" style={{ backgroundColor: 'var(--color-input-bg)', border: '1px solid var(--color-input-border)', color: 'var(--color-input-text)' }}>
                            {difficultyLabels.map((d) => (<option key={d.key} value={d.key}>{d.label}</option>))}
                        </select>
                         {disabled && <p className="text-xs text-[var(--color-text-muted)] mt-1">Não é possível mudar a dificuldade durante um jogo.</p>}
                    </div>
                     <div>
                        <label className="text-sm font-medium text-[var(--color-text-header)]">Tema Visual</label>
                        <div className="mt-2 grid grid-cols-3 gap-2">
                            {themes.map(t => (
                                <button 
                                    key={t.key} 
                                    onClick={() => setTheme(t.key)} 
                                    className="p-2 rounded-lg text-center font-semibold border-2 transition-colors"
                                    style={{
                                        backgroundColor: theme === t.key ? 'var(--color-button-theme-selected-bg)' : 'var(--color-button-theme-bg)',
                                        color: theme === t.key ? 'var(--color-button-theme-selected-text)' : 'var(--color-button-theme-text)',
                                        borderColor: theme === t.key ? 'var(--color-button-theme-selected-border)' : 'var(--color-button-theme-border)',
                                    }}
                                    onMouseEnter={(e) => {
                                        if (theme !== t.key) {
                                            e.currentTarget.style.backgroundColor = 'var(--color-button-hover-bg)';
                                        }
                                    }}
                                    onMouseLeave={(e) => {
                                        if (theme !== t.key) {
                                            e.currentTarget.style.backgroundColor = 'var(--color-button-theme-bg)';
                                        }
                                    }}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};


// =================================================================================
// COMPONENTE PRINCIPAL DO APP
// =================================================================================

function App() {
  const [difficulty, setDifficulty] = useState<DifficultyKey>(() => load("pd_diff", "normal"));
  const [theme, setTheme] = useState<Theme>(() => load("pd_theme", "dark"));
  const [history, setHistory] = useState<Round[]>([]);
  const [currentRound, setCurrentRound] = useState(1);
  const [locked, setLocked] = useState(false);
  const [status, setStatus] = useState<string>("Pronto para jogar.");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const grimTriggered = useRef(false);

  // Efeito para título da página e favicon
  useEffect(() => {
    document.title = "Dilema do Prisioneiro";
    const favicon = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
    if (!favicon) {
      const newFavicon = document.createElement('link');
      newFavicon.rel = 'icon';
      newFavicon.href = `data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🤝</text></svg>`;
      document.head.appendChild(newFavicon);
    }
  }, []);
  
  useEffect(() => { document.documentElement.dataset.theme = theme; save("pd_theme", theme); }, [theme]);
  useEffect(() => save("pd_diff", difficulty), [difficulty]);

  const scores = useMemo(() => { const totalP = history.reduce((a, r) => a + r.payoffPlayer, 0); const totalC = history.reduce((a, r) => a + r.payoffCpu, 0); return { player: totalP, cpu: totalC }; }, [history]);
  const chartData = useMemo(() => { let cp = 0, cc = 0; return history.map((r) => { cp += r.payoffPlayer; cc += r.payoffCpu; return { round: r.round, Jogador: cp, CPU: cc }; }); }, [history]);
  const gameOver = currentRound > ROUNDS_TOTAL;

  const resetGame = useCallback(() => { setHistory([]); setCurrentRound(1); grimTriggered.current = false; setStatus("Novo jogo iniciado."); setLocked(false); }, []);
  const decideCpuMove = useCallback((hist: Round[]): { move: Move; note?: string } => {
    switch (difficulty) {
      case "easy": return cpuEasy();
      case "normal": return cpuNormal(hist);
      case "hard": return cpuHard(hist, grimTriggered);
      case "ruthless": return cpuRuthless(hist);
      case "expert": return cpuExpert(hist, DEFAULT_MATRIX);
      default: return cpuNormal(hist);
    }
  }, [difficulty]);

  const playRound = useCallback(async (playerMove: Move) => {
    if (locked || gameOver) return;
    setLocked(true);
    setStatus("CPU está pensando...");
    const { move: cpuChosen, note } = decideCpuMove(history);
    const [payP, payC] = payoff(DEFAULT_MATRIX, playerMove, cpuChosen);
    await new Promise((r) => setTimeout(r, 400));
    const newRound: Round = { round: currentRound, player: playerMove, cpu: cpuChosen, payoffPlayer: payP, payoffCpu: payC, note: note || '' };
    setHistory((h) => [...h, newRound]);
    let statusText = "";
    if (playerMove === 'C' && cpuChosen === 'C') statusText = "Ambos cooperaram.";
    else if (playerMove === 'D' && cpuChosen === 'D') statusText = "Ambos traíram.";
    else if (playerMove === 'C' && cpuChosen === 'D') statusText = "Você cooperou, mas foi traído.";
    else if (playerMove === 'D' && cpuChosen === 'C') statusText = "Você traiu e ganhou a vantagem.";
    setStatus(statusText);
    setCurrentRound((r) => r + 1);
    setLocked(false);
  }, [locked, gameOver, history, decideCpuMove, currentRound]);

  const currentDifficultyLabel = difficultyLabels.find(d => d.key === difficulty)?.label || '';

  return (
    <div className="min-h-screen w-full bg-[var(--color-bg-main)] text-[var(--color-text-body)] font-sans p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto">
        <header className="relative text-center mb-8">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-sky-400 to-emerald-500">
            Dilema do Prisioneiro
          </h1>
          <div className="text-[var(--color-text-body)] mt-2 flex justify-center items-center gap-4">
            <span>Rodada {Math.min(currentRound, ROUNDS_TOTAL)} / {ROUNDS_TOTAL}</span>
            <span className="hidden sm:inline">|</span>
            <span className="hidden sm:inline">CPU: {currentDifficultyLabel}</span>
          </div>
          <button 
            onClick={() => setIsSettingsOpen(true)} 
            className="absolute top-0 right-0 p-2 rounded-lg transition-all duration-200 hover:scale-105"
            style={{ 
              backgroundColor: 'var(--color-button-icon-bg)',
              color: 'var(--color-button-icon-text)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-button-icon-hover-bg)';
              e.currentTarget.style.color = 'var(--color-button-icon-hover-text)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-button-icon-bg)';
              e.currentTarget.style.color = 'var(--color-button-icon-text)';
            }}
          >
            <Settings size={28} />
          </button>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 flex flex-col gap-6">
            <PlayerActions onPlay={playRound} onReset={resetGame} locked={locked} gameOver={gameOver} />
            <CumulativeChart chartData={chartData} />
            <HistoryTable history={history} />
          </div>
          <div className="lg:col-span-1 flex flex-col gap-6">
            <ScoreboardCard scores={scores} status={status} gameOver={gameOver} />
          </div>
        </main>
      </div>
      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)}
        difficulty={difficulty}
        setDifficulty={setDifficulty}
        theme={theme}
        setTheme={setTheme}
        disabled={history.length > 0}
      />
    </div>
  );
}

export default App;
