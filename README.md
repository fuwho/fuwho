<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/header-dark.svg">
  <img alt="Sultan. Cybersecurity student. I test web applications with permission, and build networks that leave scanners nothing to find." src="./assets/header-light.svg" width="100%">
</picture>

I'm working through INE's Penetration Testing Student path toward the eJPT. Most of what I build sits on one side of that line or the other: tools that find weaknesses in web apps, and systems designed so there's nothing to find.

### What I've built

**[ZeroPort](https://github.com/fuwho/zeroport)**, a private network with no listening port on the internet, so there is nothing to scan or flood. Access expires on its own, FROST threshold signatures mean no single administrator can betray it, and every connection is tied to a cryptographic identity. The crypto is written against Node's standard library, with no dependencies. There's a [live explainer](https://zeroport.vercel.app) if you'd rather see it than read it.

**Raqib** (رقيب, "the watcher"), a web vulnerability scanner. It maps each finding to the OWASP Top 10:2025, scores it with CVSS v4.0 and writes out the exact fix. It refuses to run without an authorisation check, stays on one domain and rate-limits itself, because a scanner that can be pointed anywhere is a liability. Repository coming soon.

**[Thuraya](https://github.com/fuwho/thuraya)** (ثُرَيّا), a financial-intelligence dashboard in React, Vite and Tailwind, in English and Arabic with full right-to-left layout. [Live demo](https://thuraya-omega.vercel.app).

**Sikkah** (سكّة), Saudi computing careers drawn as a metro map: 8 lines, 44 skills as stations, and a hand-checked course at every stop. Node, Express and MySQL, with 92 tests. Repository coming soon.

**[CS330 Matrix Parallelism](https://github.com/fuwho/CS330-Matrix-Parallelism)**, matrix computation split across threads in C, for an operating systems course.

### The lost star

Most people can count six stars in Thuraya. The old stories say there used to be seven. The header above has the seventh too; you just can't see it.

Find it and you'll have a flag in the form `fuwho{...}`. To submit, [open an issue](https://github.com/fuwho/fuwho/issues/new?title=flag%3A%20&body=Put%20your%20flag%20in%20the%20title%2C%20after%20%22flag%3A%22.%20A%20bot%20will%20answer%20within%20a%20minute.) titled `flag: fuwho{...}`. A GitHub Action checks it, replies, and adds you to the list below if you're right.

<!-- you found the README's source. first half: ZnV3aG97dGgzX2wwc3Rfc3Q0cl -->

<details>
<summary>Hint 1</summary>
<br>
An image on GitHub is a file, and a file has source. Open the header on its own.
</details>

<details>
<summary>Hint 2</summary>
<br>
The star only holds half. The other half is in this README, somewhere the rendered page doesn't show.
</details>

<details>
<summary>Hint 3</summary>
<br>
Put the two halves together before you decode them.
</details>

**Found it so far:**
<!-- solvers:start -->
nobody yet
<!-- solvers:end -->

### Elsewhere

When I'm not doing this, I'm usually gaming.
