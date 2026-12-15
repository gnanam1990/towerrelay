import { readEnv } from "@/server/env";
import { SeatPicker } from "@/ui/SeatPicker";

export const dynamic = "force-dynamic";

export default function Landing() {
  const env = readEnv();
  const demo = env.appMode === "demo";
  return (
    <main id="main" className="page landing">
      <header className="landing-hero">
        <p className="eyebrow">Synthetic property · Harbor House · 12 floors · 48 homes</p>
        <h1 className="display">Planned maintenance, without anyone explaining their household in public.</h1>
        <p className="lede">
          The water crew offers plans. Each affected home privately says how long it can manage without water. TowerRelay picks the least disruptive plan that fits everyone, and an OpenUI panel walks
          each person through only their own decision.
        </p>
      </header>
      {demo ? (
        <SeatPicker canReset={env.demoResetEnabled} />
      ) : (
        <p className="card">Open the personal link your building manager sent you. Demo seats are disabled on this deployment.</p>
      )}
      <footer className="landing-foot muted small">
        Every name, home and limit here is synthetic. Real-world plans need approval by a competent operator.{" "}
        <a href="/lab">Renderer fixture</a>
      </footer>
    </main>
  );
}
