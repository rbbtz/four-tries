import "@fontsource-variable/onest";
import "./style.css";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { explain, groups, jobs, type Model, models, type Run, stairs, tool, unsolved, wins, type Zone, zone } from "./data";
import summary from "./summary.json";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const ZONES: [Zone, string][] = [
  ["every", "right every time"],
  ["some", "right sometimes"],
  ["never", "never right"],
];
const COUNT = ["none of four tries", "one of four tries", "two of four tries", "three of four tries", "all four tries"];
const KINDS: Record<string, string> = { c: "Customer", a: "Agent", s: "Search", t: "Action", u: "Customer action" };

function read() {
  const [slug, id] = location.hash.slice(1).split("/");
  return { model: models.find((m) => m.slug === slug) ?? models[0], job: jobs.some((j) => j.id === id) ? id : "" };
}

/** A job worth opening first. In "Refund wrong charges on four accounts", the same call can end in four different refunds. */
const interesting = (m: Model) => {
  const some = stairs(m).filter((s) => zone(s.mark) === "some");
  return (some.find((s) => s.job.id === "074") ?? some.find((s) => wins(s.mark) === 2) ?? stairs(m)[0]).job.id;
};

function Marks({ mark }: { mark: string }) {
  return (
    <>
      {[...mark]
        .sort()
        .reverse()
        .map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: four fixed places
          <i key={i} className={c === "1" ? "yes" : "no"} />
        ))}
    </>
  );
}

function Tape({ model, job, onJob }: { model: Model; job: string; onJob: (id: string) => void }) {
  const order = useMemo(() => stairs(model), [model]);
  const [over, setOver] = useState<string>();
  const seen = order.find((s) => s.job.id === (over ?? job)) ?? order[0];
  const at = Math.max(
    0,
    order.findIndex((s) => s.job.id === job),
  );
  const box = useRef<HTMLDivElement>(null);
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = order[(at + by + order.length) % order.length].job.id;
    onJob(next);
    box.current?.querySelector<HTMLElement>(`[data-job="${next}"]`)?.focus();
  };
  return (
    <div
      className="tape"
      ref={box}
      role="radiogroup"
      aria-label="97 bank jobs. Pick one to compare its four tries."
      onKeyDown={keys}
      onPointerLeave={() => setOver(undefined)}
    >
      {ZONES.map(([z, words]) => {
        const list = order.filter((s) => zone(s.mark) === z);
        return (
          <div key={z} className={`zone ${z}`} style={{ flexGrow: list.length }}>
            <p>
              <b>{list.length}</b> {words}
            </p>
            <div>
              {list.map((s) => (
                // biome-ignore lint/a11y/useSemanticElements: a column of four dots cannot be drawn with a native radio
                <button
                  key={s.job.id}
                  type="button"
                  role="radio"
                  data-job={s.job.id}
                  aria-checked={s.job.id === job}
                  aria-label={`${s.job.title}: right on ${COUNT[wins(s.mark)]}`}
                  tabIndex={s.job.id === order[at].job.id ? 0 : -1}
                  onClick={() => onJob(s.job.id)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setOver(s.job.id)}
                >
                  <Marks mark={s.mark} />
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <p className="seen" aria-hidden="true">
        {seen.job.title}. Right on {COUNT[wins(seen.mark)]}.
      </p>
    </div>
  );
}

function Replay({ model, job }: { model: Model; job: string }) {
  const [all, setAll] = useState<{ slug: string; runs: Run[][] }>();
  const [failed, setFailed] = useState("");
  const [picked, setPicked] = useState<number>();
  const talk = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const stop = new AbortController();
    setFailed("");
    fetch(`runs/${model.slug}.json`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((runs: Run[][]) => setAll({ slug: model.slug, runs }))
      .catch(() => !stop.signal.aborted && setFailed("The recordings did not load. Check your connection and pick the model again."));
    return () => stop.abort();
  }, [model.slug]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new job starts on its most telling try
  useEffect(() => setPicked(undefined), [job, model.slug]);
  const at = jobs.findIndex((j) => j.id === job);
  const runs = all?.slug === model.slug ? all.runs[at] : undefined;
  const wrong = runs?.findIndex((r) => !r.ok) ?? -1;
  const now = picked ?? Math.max(0, wrong);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll back up when the conversation changes
  useEffect(() => {
    talk.current?.scrollTo(0, 0);
  }, [now, job, model.slug]);
  const run = runs?.[now];
  const longest = Math.max(1, ...(runs?.map((r) => r.events.length) ?? []));
  const steps = [...new Set(runs?.[0].steps.map(([name]) => name))];
  const count = (r: Run, name: string) => [r.steps.filter(([n, done]) => n === name && done).length, r.steps.filter(([n]) => n === name).length];
  const mark = model.marks[at];

  return (
    <section className="replay" id="replay">
      <header>
        <h2>{jobs[at].title}</h2>
        <p>
          {model.name} got this right on {COUNT[wins(mark)]}. {wins(mark) > 0 && wins(mark) < 4 ? "Same customer, same request, same rules." : ""}
        </p>
      </header>
      {failed && <p role="alert">{failed}</p>}
      <div className="lanes">
        {[0, 1, 2, 3].map((i) => {
          const r = runs?.[i];
          return (
            <button key={i} type="button" className={`lane ${mark[i] === "1" ? "yes" : "no"}`} aria-pressed={now === i} onClick={() => setPicked(i)}>
              <span className="which">
                <i />
                Try {i + 1}
              </span>
              <span className="track" aria-hidden="true">
                {r?.events.map(([k], n) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: events are fixed and in order
                  <i key={n} className={k} style={{ width: `${100 / longest}%` }} />
                ))}
              </span>
              <span className="why">{r ? explain(r) : "\u00a0"}</span>
            </button>
          );
        })}
        <p className="key" aria-hidden="true">
          <i className="c" /> Customer speaks <i className="a" /> Agent speaks <i className="s" /> Looks something up <i className="t" /> Uses a bank tool
        </p>
      </div>
      <div className="pair">
        <div>
          <h3>What the job required</h3>
          <p className="small">A step counts as done only when every detail in it is right.</p>
          {runs && !steps.length && <p>No bank actions. The right answer was to do nothing to the account.</p>}
          {steps.length > 0 && (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Step</th>
                    {[1, 2, 3, 4].map((n) => (
                      <th key={n} scope="col">
                        Try {n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {steps.map((name) => (
                    <tr key={name}>
                      <th scope="row">{tool(name)}</th>
                      {runs?.map((r, i) => {
                        const [done, all] = count(r, name);
                        return (
                          // biome-ignore lint/suspicious/noArrayIndexKey: four fixed tries
                          <td key={i} className={done === all ? "yes" : "no"}>
                            {all > 1 ? `${done} of ${all}` : done ? "Done" : "Missed"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div>
          <h3>Try {now + 1}, as it happened</h3>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs to be reachable by keyboard */}
          <ol className="talk" ref={talk} tabIndex={0} aria-label={`Conversation in try ${now + 1}`}>
            {run?.events.map(([k, v], n) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: events are fixed and in order
              <li key={n} className={k}>
                <b>{KINDS[k]}</b>
                <span>{k === "s" ? `Searched the bank's files ${v === 1 ? "once" : `${v} times`}` : k === "t" || k === "u" ? tool(String(v)) : v}</span>
              </li>
            ))}
            {run && (
              <li className={`end ${run.ok ? "yes" : "no"}`}>
                <b>{run.ok ? "Right" : "Wrong"}</b>
                <span>{explain(run)}</span>
              </li>
            )}
          </ol>
        </div>
      </div>
    </section>
  );
}

function App() {
  const first = useMemo(read, []);
  const [model, setModel] = useState(first.model);
  const [job, setJob] = useState(first.job || interesting(first.model));
  useEffect(() => history.replaceState(null, "", `#${model.slug}/${job}`), [model, job]);
  const every = stairs(model).filter((s) => zone(s.mark) === "every").length;
  const total = summary.failed;
  const causes = [
    ["Got a detail wrong", summary.causes.wrong],
    ["Skipped a required step", summary.causes.missed],
    ["Did something extra", summary.causes.extra],
    ["Something else", summary.causes.other + summary.causes.stuck + summary.causes.lost],
  ] as [string, number][];
  const pick = (id: string) => {
    setJob(id);
    document.getElementById("replay")?.scrollIntoView();
  };

  return (
    <main>
      <section className="top">
        <div className="words">
          <h1>Right once is not right every time</h1>
          <p>
            I took 3,492 recorded calls between AI agents and a made up bank's customers. Each job was run four times. {model.name} handles a call correctly{" "}
            {pct(model.once)} of the time, but gets only {every} of 97 jobs right on all four tries.
          </p>
        </div>
        <fieldset className="models">
          <legend>
            <span>Pick a model</span>
            <span>
              <i className="once" /> Right on one try
            </span>
            <span>
              <i className="all" /> Right on all four
            </span>
          </legend>
          {models.map((m) => (
            <button key={m.slug} type="button" aria-pressed={m === model} onClick={() => setModel(m)}>
              <b>{m.name}</b>
              <span className="bar">
                <i className="once" style={{ width: `${(m.once / models[0].once) * 100}%` }} />
                <i className="all" style={{ width: `${(m.every / models[0].once) * 100}%` }} />
              </span>
              <em>
                {pct(m.once)} <span>to</span> {pct(m.every)}
              </em>
            </button>
          ))}
        </fieldset>
        <Tape model={model} job={job} onJob={setJob} />
      </section>

      <Replay model={model} job={job} />

      <section className="trust">
        <h2>Three clean tests still leave about a 1 in 8 chance of failure</h2>
        <p>Teams often test a job once, see it work and ship it. Across all nine models, here is how often the next try worked after a clean streak.</p>
        <ol>
          {summary.after.map((p, i) => (
            <li key={p}>
              <span aria-hidden="true">
                {[0, 1, 2].slice(0, i + 1).map((n) => (
                  <i key={n} />
                ))}
              </span>
              <b>{pct(p)}</b>
              <p>after {["one clean test", "two clean tests", "three clean tests"][i]}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="hand">
        <h2>Which jobs would you hand over?</h2>
        <p>
          One score hides this. {model.name} can be steady on one kind of request and lost on the next. Each circle is a job, and its number is how many of the
          four tries went right. Pick one to replay it.
        </p>
        <ul>
          {groups(model).map((g) => (
            <li key={g.name}>
              <b>{g.name}</b>
              <div>
                {g.list.map((s) => (
                  <button
                    key={s.job.id}
                    type="button"
                    className={zone(s.mark)}
                    aria-label={`${s.job.title}: ${wins(s.mark)} of 4 tries right`}
                    title={s.job.title}
                    onClick={() => pick(s.job.id)}
                  >
                    {wins(s.mark)}
                  </button>
                ))}
              </div>
              <span>
                {g.every} of {g.list.length} every time
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="fails">
        <div>
          <h2>Half the failures are a wrong detail, and agents rarely call for help</h2>
          <p>
            {total.toLocaleString("en-US")} calls failed across the nine models. In {pct(1 - summary.handed / total)} of them the agent finished the call
            without passing the customer to a person.
          </p>
        </div>
        <ul>
          {causes.map(([name, n]) => (
            <li key={name}>
              <span>{name}</span>
              <div>
                <i style={{ width: `${(n / causes[0][1]) * 100}%` }} />
              </div>
              <b>{pct(n / total)}</b>
            </li>
          ))}
        </ul>
      </section>

      <section className="notes">
        <div>
          <h3>Where the calls come from</h3>
          <p>
            <a href="https://github.com/sierra-research/tau2-bench">tau2-bench</a> by Sierra Research, a public test under the MIT License, with runs published
            from May to August 2026. An AI plays the customer. The bank and every person in it are invented.
          </p>
        </div>
        <div>
          <h3>Why these nine models</h3>
          <p>
            I counted every call again and kept only models where my count matches the published score. Some newer runs have dozens of missing calls and some
            older ones were scored again later, so I left them out. All nine were tested with the same search tools and the same AI customer.
          </p>
        </div>
        <div>
          <h3>What to keep in mind</h3>
          <p>
            Four tries is a small number for any one job. {unsolved} jobs were never solved by any model here, which may point to faults in the test itself. The
            reason shown for each failure is my own reading, found by comparing the agent's actions with the required ones. Long messages are cut short.
          </p>
        </div>
        <p>
          Built by <a href="https://github.com/rbbtz">Rob Betz</a>. <a href="https://github.com/rbbtz/four-tries">Read the code</a>.
        </p>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
