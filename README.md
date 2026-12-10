# Pilot

**Design on your running app. Your agents code it, Pilot checks it.**

https://github.com/user-attachments/assets/ec5ad851-35b6-4b15-b19e-57bb56b3db90

Pilot turns the page you're building into a design surface for your agents. You edit and comment, they write the code while you keep going, and Pilot checks the real page to show you what landed, not what the agent says it did.

- **Edit.** Select an element, type a property the way you'd type a Tailwind class (`pt`, `w`, `gap`), and set it with a visual control. Your edits follow the project's breakpoints and states (`md:`, `hover:`, `dark:`).
- **Ask for a change.** Click an element with the comment tool and say what you want, in your own words. The agent makes the change, looks at it on your page before it finishes, and tells you in a line what it did.
- **Try versions.** **Variants** gives you three versions of an element to try on your page, in the direction you write. Send the one you like.
- **Make it hold up.** **Make responsive**, **Make accessible** and **Break and fix** make an element work at every screen width, for everyone, and with real-world content. Pilot measures the problems before and after.
- **Use your skills.** Type `/` in a comment to use one of your agent's skills, or your team's.

> **Early preview (0.x).** It works, and things will change between versions.

## Install

Pilot works with **Claude Code**, **Codex** or **Cursor**, on your agent's usual plan.

1. **Paste this into your agent's chat**, in your project:

   ```
   Set up Pilot in this project: run `npx usepilot@latest init` and follow what it prints.
   ```

   Your agent sets Pilot to start with your dev server. It only runs while you develop, on your computer: it never ships to production.

2. **Restart your dev server** and open your app. **Option+P** (Alt+P on Windows and Linux) opens or hides Pilot.

3. **Sign in once**, when Pilot asks: the first time you send something, it opens your agent's sign-in page.

Your agent works with the permissions you've already given it: it edits your project's files, and anything it would ask you about is refused, since no one is there to answer.

**To update**, run `npx usepilot@latest update` in your project's folder, then restart your dev server.

## Learn more

Everything Pilot does, its shortcuts, and what to do when something's stuck are in the [guide](packages/usepilot/GUIDE.md), which ships with Pilot: `npx usepilot guide` prints it for your version, and your agent can answer from it.

## Working on Pilot

```bash
pnpm install
```

```bash
pnpm dev
```

The playground opens at http://localhost:5180. Everything else is in [docs/](docs/README.md): how each part works and why, development and releasing, and the [roadmap](docs/roadmap.md).

## License

[FSL-1.1-MIT](LICENSE.md) (Functional Source License, MIT Future License). The code is public and free to use, modify and share, including at work, for anything except a competing commercial product or service built from it. Each version becomes MIT two years after it's released.
