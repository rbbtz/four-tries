# Four Tries

**Replay 3,492 AI agent calls and see which jobs get done right every time.**

[Open the live page](https://rbbtz.github.io/four-tries/)

[![Test and publish](https://github.com/rbbtz/four-tries/actions/workflows/deploy.yml/badge.svg)](https://github.com/rbbtz/four-tries/actions/workflows/deploy.yml)

![Rows of green, coral and hollow dots under the headline Right once is not right every time](public/screenshot.png)

## The problem

AI agents look finished in a demo. Then a customer asks for the same thing twice and gets two different answers. One success tells you an agent can do a job. It does not tell you the agent will.

Most scores report how often an agent is right on a single try. A team deciding what to launch needs a different number: which jobs come out right every time?

## What it does

- **The staircase:** 97 bank jobs, four tries each, sorted from always right to never right. The coral ones in the middle are the trap.
- **Four tries side by side:** pick a job and compare what happened, step by step, with a plain reason for each failure.
- **The full call:** read the conversation for any try.
- **Nine models:** switch between them and watch the staircase move.
- **What to hand over:** see which kinds of job each model finishes every time.

## What the data shows

| Model           | Right on one try | Right on all four |
| --------------- | ---------------- | ----------------- |
| Qwen 3.8 Max    | 55%              | 35%               |
| Claude Opus 5   | 49%              | 32%               |
| Grok 4.5        | 48%              | 32%               |
| GPT-5.5         | 44%              | 30%               |
| Claude Opus 4.7 | 40%              | 25%               |
| Claude Opus 4.8 | 40%              | 23%               |
| Kimi K3         | 37%              | 18%               |
| GLM-5.2         | 37%              | 13%               |
| Inkling         | 25%              | 11%               |

- **A clean test is weak proof.** After one success the next try worked 78% of the time. After three in a row it was 88%, so about 1 in 8 still failed.
- **Half the failures are a wrong detail,** such as refunding $14 when the answer was $14.50.
- **Agents rarely ask for help.** In 87% of failed calls, the agent finished without passing the customer to a person.

## Who it is for

- **A product manager** deciding which requests an agent should take first.
- **A support or operations lead** who needs to know where people must stay involved.
- **An engineer** who wants to see how a run went wrong without reading raw logs.

## Decisions worth explaining

- **Jobs come before models.** Rankings change every month. The question "which jobs are safe?" does not.
- **Every score is one click from its evidence.** Each dot opens the call behind it.
- **I left models out.** I kept only the nine whose published scores I could reproduce from the recordings.
- **Reasons are in plain words.** "Amount should be $14.50, but was $14" is something a whole team can discuss.

## How the design works

Everything is a dot. Filled means right and hollow means wrong. Four dots make a job, and 97 jobs make a staircase. Coral marks the jobs that work sometimes, because those are the ones that pass a demo and fail a customer.

The colors come from one set in _A Dictionary of Color Combinations_, which Sanzo Wada began in the 1930s. Every project of mine uses the same set.

## How it works

1. [`tools/build.py`](tools/build.py) downloads the recordings, compares each call with the steps the job required, and stops if a score does not match the published one.
2. [`tools/jobs.csv`](tools/jobs.csv) gives each job a plain title and a group. I wrote these.
3. [`src/data.ts`](src/data.ts) turns tool names and mistakes into sentences.
4. [`src/app.tsx`](src/app.tsx) draws the page. Each model's recordings load only when you pick it.

## How I checked it

The tests recount every score from the recordings and compare it with the published figure. They also work out the "next try" numbers a second way, by going through every order of four tries.

## Limits

- Four tries is a small number for any one job.
- An AI plays the customer, and the bank is invented. Real customers are messier.
- 16 jobs were never solved by any of the nine models. That may point to faults in the test itself.
- The reason for each failure is my own reading. When a call went wrong in several ways, it shows one.
- Some newer runs were missing dozens of calls and some older ones had been scored again, so those models are left out.
- Two GPT-5.5 calls have no result and count as wrong, which puts my figure slightly under the published 44.6%.

## Built with

| Part                            | Tool                                                                 |
| ------------------------------- | -------------------------------------------------------------------- |
| Interface                       | React 19 and TypeScript                                              |
| Data cleaning                   | Python, with no packages                                             |
| Build                           | Vite 8                                                               |
| Unit tests                      | Vitest                                                               |
| Browser and accessibility tests | Playwright and axe                                                   |
| Code style                      | Biome                                                                |
| Publishing                      | GitHub Actions, which releases the page only after every test passes |

## Run it

Needs Node 22 or later.

```
npm install
npm run dev
```

```
npm run lint
npm test
npm run build
npm run e2e
```

## About

I'm [Rob Betz](https://github.com/rbbtz), a product manager in Brooklyn. More of my projects are on [my GitHub profile](https://github.com/rbbtz).

The recordings come from [tau2-bench](https://github.com/sierra-research/tau2-bench) by Sierra Research, used under [the MIT License](tools/tau2-bench-LICENSE). The code here is also under the MIT License. This project is not connected to Sierra or to any company whose model appears in it.
