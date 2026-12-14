# kooki

**An external working memory for ADHD and overloaded minds.** Drop one messy thought, by text, voice or photo. kooki sorts it into a memory you can see, edit and export, and hands back **one** next action.

> Most ADHD apps turn your rambling into a to-do list. kooki turns it into a memory that remembers for you.

Built for the **AWS Amplify your Ideas Competition** · Category: Daily Life Enhancement

- **Live app:** _link coming with the submission_
- **Demo video:** _link coming with the submission_
- **En español:** [resumen al final](#en-español)

| One question, and why it's asked | A school flyer becomes a plan | Your memory, as plain JSON | What it noticed, if you say yes |
|---|---|---|---|
| ![After "we're out of milk", kooki adds milk to the list, asks whether to add coffee beans too, and explains: bought 16 days ago, usually every 14 days](docs/assets/demo-why.png) | ![kooki read a school flyer: the play on Friday at 12:00, with the fee as the next action, the payment date and the costume to bring](docs/assets/demo-flyer.png) | ![The groceries memory with Edit and Delete on each item, and the JSON behind it](docs/assets/demo-memory.png) | ![The demo's main screen: the capture box and a suggestion to make the steps 3 minutes long, with Yes, Not now and Why](docs/assets/demo-learned.png) |

<sub>Screenshots from the demo, with made-up data and scripted replies.</sub>

## What it does

- **One box for everything.** Groceries, work follow-ups, meals, ideas, chores and the kids' school schedule go into the same box. One capture can update several parts of your memory.
- **One action, at most one question.** No piles of overdue tasks, no red counters.
- **"Why are you asking me this?"** Every proactive question carries the facts it came from, and the app shows them.
- **Make it smaller.** A task becomes three physical steps that fit the free time you have before your next event.
- **Home, kids and school.** Weekly schedules, flyers read from a photo, what to bring, what to pay, and the clashes with your meetings.
- **Fog mode and guilt-free restarts.** On a heavy day kooki shrinks to the minimum. After days away, it moves old follow-ups to the archive and asks for just one thing.
- **What I learned about you.** kooki proposes adjustments from how you use it, with the evidence. Nothing you see changes until you say yes.

kooki is **not a medical device** and gives no medical or nutrition advice. It talks about eating regularly, not about calories: rough estimates are off unless you turn them on, and there are no goals or limits.

## Try the demo

Open the app and tap **Try the demo**. There is no account and no captcha. You get two weeks of made-up memory belonging to Alex, who works and looks after two kids.

1. Type `we're out of milk`, save, and tap **Why are you asking me this?**
2. Tap **Use the sample flyer** and save.
3. Tap **Make it smaller** on the next action.
4. Scroll down to Alex's memory: edit something, or open **Show JSON**.

What you change stays in your browser. The demo uses the real model within a daily budget, so its wording varies. Past that budget, or if the backend is down, it answers from a script.

## How it works

```mermaid
flowchart LR
  subgraph Browser["Browser (PWA)"]
    UI["Capture: text, voice, photo"]
    Demo["Demo memory in IndexedDB"]
  end
  subgraph Amplify["AWS Amplify Gen 3"]
    API["Next.js route handlers /api/*"]
    Auth["Better Auth"]
    DB[("Postgres + RLS<br/>JSON memory documents")]
  end
  UI --> API
  Demo --> API
  UI -->|sign in| Auth
  UI -->|read own memory| DB
  API -->|write as the signed-in user| DB
  API -->|one call per turn| Bedrock["Amazon Bedrock<br/>Nova 2 Lite"]
  API -->|photos, 30 days| S3[("Private S3 bucket")]
  Cron["GitHub Actions, daily<br/>keep-alive and clean-up"] --> API
  Push["Amazon EventBridge, 8:17 am<br/>card of the day by push"] --> API
```

**The model interprets, the code calculates.** Each capture is one Bedrock request with a forced tool, so the answer is structured data (an invalid answer gets one retry). That answer is untrusted input: the server checks it against a schema and an allowlist of documents and operations before writing. Dates, purchase cycles, free minutes, clashes and the evidence behind each question are computed in code, not by the model.

If the model doesn't answer, the thought isn't lost: your text goes to the parking lot. Without a connection, it waits on your phone.

Full design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (in Spanish).

| Layer | Choice |
|---|---|
| App | Next.js (App Router), strict TypeScript, Tailwind, installable PWA, English and Spanish |
| Platform | AWS Amplify Gen 3, Basic plan |
| Data | Amplify's managed Postgres and Data API with row level security |
| Sign-in | Better Auth (managed by Amplify), Cloudflare Turnstile on sign-up |
| AI | Amazon Nova 2 Lite on Amazon Bedrock, text and images |
| Photos | Amazon S3, private bucket with a lifecycle rule |

## Security and privacy

- **Row level security on every table**, with tests that act as different users and as an anonymous one.
- **No AWS keys in the app.** Bedrock and S3 come through Amplify integrations with scoped roles.
- **Photos lose their metadata** (including GPS) in your browser, and again on the server, before they are stored, and are deleted after 30 days.
- **Voice is transcribed by your browser.** kooki only receives the text. Depending on the browser, its maker may process the audio.
- **The admin panel never shows what you wrote.** It sees counts, and can look up an account by its email to block or delete it. Usage events keep only a type and a time.
- **You can see, fix, export or delete everything**, including the account.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Run it locally

You need Node.js 22.12 or later, Docker and a recent AWS CLI (one that has `aws amplifygen3`).

```bash
git clone https://github.com/rokketmx/kooki.git
cd kooki
npm ci
aws amplifygen3 local run
```

The last command starts Postgres, sign-in and the dev server at `http://localhost:3000`. The demo works right away with scripted answers. The variables for everything else (Bedrock, S3, Turnstile, push) are listed, by name only, in [.env.example](.env.example).

```bash
npm run typecheck && npm run lint && npm test && npx knip
npm run test:rls    # row level security, against the local stack
npm run test:e2e    # Playwright, against the local stack
```

### Deploy your own

[amplify.jsonc](amplify.jsonc) describes the app. With the AWS CLI: `aws amplifygen3 create`, connect the `bedrock` and `s3` integrations (the bucket must already exist and be private), then `aws amplifygen3 deploy`. Section 2 of [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the exact commands.

On the Basic plan the backend pauses after 7 days without use, and a visit doesn't wake it. [keepalive.yml](.github/workflows/keepalive.yml) runs a real query once a day to prevent that.

## How it was built

Jaime Barajas built kooki with Claude Code and the **Agent Toolkit for AWS**, using its `aws-amplify` skill for the Amplify Gen 3 work. The process is in the repo:

- [docs/evidence/AGENT-TOOLKIT.md](docs/evidence/AGENT-TOOLKIT.md): what the skill did, task by task.
- [CLAUDE.md](CLAUDE.md) and [.claude/](.claude/): the rules, agents and skills that guided the work.
- [docs/devlog/DECISIONS.md](docs/devlog/DECISIONS.md): what was decided, what was discarded and why.

## Costs

The app runs on Amplify's Basic plan (USD 0). Bedrock and S3 are billed separately, with daily caps on model calls. _Measured costs coming with the submission._

## En español

kooki es una **memoria de trabajo externa** para personas con TDAH y mentes saturadas. Sueltas un pensamiento desordenado (texto, voz o foto), kooki lo ordena en una memoria que puedes ver, corregir y llevarte, y te devuelve **una** sola acción siguiente.

- **Pruébalo sin cuenta:** abre la app en español y toca **Probar la demo**.
- **Cada pregunta se explica:** "¿Por qué me preguntas esto?" muestra los datos de los que salió.
- **Tus datos son tuyos:** puedes exportarlos o borrarlos cuando quieras, y las fotos se borran a los 30 días.

No es un dispositivo médico ni da consejo médico o nutricional.

## License

Copyright (C) 2026 Jaime Barajas.

kooki is free software licensed under the **GNU Affero General Public License v3.0 only** ([AGPL-3.0-only](LICENSE)). If you run a modified version as a network service, you must offer its source code to its users (section 13).

The **kooki** name and logo are not covered by this license and may not be used for other products without permission.

External contributions are not being accepted at this time.
