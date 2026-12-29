import { Hero, REPO } from "@/components/Hero";
import { Logo } from "@/components/Logo";
import { SmoothScroll } from "@/components/SmoothScroll";
import { TideScene } from "@/components/TideScene";

const STEPS = [
  ["They send you a link", "It carries their wallet address. They pick the line they never want to fall below, and it stays encrypted."],
  ["You fill the pot", "Add test cUSDC and choose the most that can go out in a period. You can close the plan and take the rest back at any time."],
  ["The tide does the rest", "Every check compares two hidden numbers. If they are low, money moves. If not, an encrypted zero does."],
];

const SEEN: [string, string, string, string][] = [
  ["Money they have left", "Hidden", "Hidden", "Visible"],
  ["Their floor", "Hidden", "Hidden", "Visible"],
  ["Your cap", "Hidden", "Visible", "Hidden"],
  ["Each refill", "Hidden", "Hidden", "In their balance"],
  ["Total for the period", "Hidden", "Visible", "In their balance"],
  ["What they pay someone", "Hidden", "Hidden", "Visible, and to the payee"],
  ["Wallets, and who supports whom", "Visible", "Visible", "Visible"],
  ["When checks and payments happen", "Visible", "Visible", "Visible"],
];

const Cell = ({ value }: { value: string }) => (
  <td className={`py-4 pr-4 ${value === "Hidden" ? "text-mist" : "font-semibold text-lamp"}`}>{value}</td>
);

export default function Home() {
  return (
    <>
      <SmoothScroll />
      <Hero />
      <main>
        <section className="bg-deep pt-16 pb-[clamp(6rem,14vw,11rem)] text-foam">
          <h2 className="wrap text-[clamp(2.2rem,5.6vw,5rem)]">
            On a public blockchain, helping your family means showing strangers what your family has.
          </h2>
        </section>
        <TideScene />

        <section className="wrap py-[clamp(5rem,11vw,9rem)]" aria-labelledby="how">
          <h2 id="how" className="text-[clamp(2.2rem,5vw,4.4rem)]">Set it up once, then stop asking.</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="border-t-2 border-deep pt-5">
                <span className="font-display text-lg font-bold text-tide">{i + 1}</span>
                <h3 className="mt-2 text-2xl">{title}</h3>
                <p className="mt-3 text-slate">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-deep py-[clamp(5rem,11vw,9rem)] text-foam" aria-labelledby="seen">
          <div className="wrap">
            <h2 id="seen" className="text-[clamp(2.2rem,5vw,4.4rem)]">Who can see what</h2>
            <p className="mt-5 max-w-2xl text-lg text-mist">
              Covertide hides amounts. It does not hide that two wallets are connected, and closing a plan early shows the
              sponsor what has gone out since the last total.
            </p>
            <div className="mt-10 overflow-x-auto" tabIndex={0} role="region" aria-label="Visibility table">
              <table className="w-full min-w-[40rem] text-left">
                <thead className="text-mist">
                  <tr className="border-b border-foam/25">
                    <th className="py-3 pr-4 font-medium"><span className="sr-only">Information</span></th>
                    {["Public", "You, the sponsor", "Them"].map((h) => <th key={h} scope="col" className="py-3 pr-4 font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {SEEN.map(([what, ...who]) => (
                    <tr key={what} className="border-b border-foam/15">
                      <th scope="row" className="py-4 pr-4 font-semibold">{what}</th>
                      {who.map((value, i) => <Cell key={i} value={value} />)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-deep pb-12 text-foam">
        <div className="wrap flex flex-col gap-6 border-t border-foam/20 pt-10 md:flex-row md:items-end md:justify-between">
          <div>
            <Logo onDark />
            <p className="mt-4 max-w-md text-mist">
              In build for BNB Smart Chain testnet with Zama&rsquo;s encryption. Test tokens only. Not audited.
            </p>
          </div>
          <a href={REPO} className="font-semibold underline decoration-lamp decoration-2 underline-offset-4">Read the code</a>
        </div>
      </footer>
    </>
  );
}
