# Facts used in the Canon viva deck

All values were read on 26 December 2026 from the running project (client :5173, API :5000, Ollama :11434) unless a row says otherwise.
"Given" means the value came from another session's run on the same day and was not re-measured for this deck.

## Team (docs/project-proposal.docx)
Muhammad Zair Khan F2025CS029, Muhammad Asad Ahsan F2025CS016, Rayan Ul Haq F2025CS026, Momin Raza F2025CS005. Web Technologies, BS Computer Science, 3rd Semester, Mr. Daniyal Baig, NASTP Institute of Information Technology (NIIT), Lahore. The proposal does not mention AI assistance, so the deck does not cite any.

## By slide
| Slide | Fact | How it was measured |
|---|---|---|
| 2 | demo finished 22 games (405.7 h), 12 films (2,004 min), 9 series (768 episodes) | `GET /api/users/demo/stats` |
| 3 | Witcher hub: 16 titles, 15 released; 3/15 = 20%, then 4/15 = 27% after logging movie-666243 | Real PUT, hub read before and after, log deleted again |
| 3 | Status words and progress fields per medium | The log form and `shared/` |
| 4 | Order: rate limit 429 (300 per 15 min), JSON only 415, body 100 kB 413, session 401, title 404, shared rules 422, then upsert, event, 201 or 200 | `server/app.js`, log route; 401, 415 and 422 also triggered live |
| 4 (notes) | 20 repeat saves: median 5.2 ms, max 8.6 ms. First save took 607 ms because it refreshed the title from TMDB | Timed from Node on this laptop |
| 4 | Refusal body: VALIDATION_ERROR, rating "Must be a whole number from 1 to 10" | Real 422 response (shortened on the slide) |
| 5 | Documents: users 6, mediaitems 537, logentries 215, reviews 55, customlists 4, franchisehubs 25, scrapedsignals 56 | Read-only count in MongoDB |
| 5 | Unique {userId, mediaId}; text index weights 10 / 2 / 1; TTL 86,400 s | `getIndexes()` and the Mongoose models |
| 6 | (2 votes, 9.5) gives 7.714; (40 votes, 8.6) gives 8.422; prior 7.0, m = 5, minimum 3 votes | Ran `rankingEngine.js`. The two games are an example, not catalog titles |
| 6 | Live means: games 8.246, films 7.211, TV 6.8. Trending .5 / .3 / .2, window 30 days, half-life 14 days | Leaderboard API and constants in the code |
| 7 | demo vs mira: 89 over 23 shared; games 91 (11), films 76 (7), series 75 (5); agreement 0.8696, overlap 35/69 | Compatibility API; components recomputed with `compatibility.js` |
| 8 | Save to event: median 4.8 ms over 20 saves; 50 stream cap; 10 arcade games | Timed over SSE; code; database |
| 8 | All 56 stored critic excerpts are the curated Wikipedia fallback | Database |
| 8 | IGN's feed host answers robots.txt with an HTML redirect page | One request to that robots.txt |
| 9 | Deep Think run: tool call 2.89 s, 10 finalists 6.94 s, cards 8.17 / 8.89 / 9.56 s, done 10.0 s; search returned 8 | One streamed run, qwen3:1.7b, RTX 4070 Laptop, another program holding GPU memory |
| 10 | Fast 4.1 s, Deep 10.0 s, Head-to-Head 6.1 s on the GPU | Own runs, one each |
| 10 | CPU only: Fast 8.9 s, Deep 26 s | Given |
| 10 | 2,304 MiB of GPU memory free; limit 5,400 MiB; 9 tokens/s | `nvidia-smi` at the time; `aiProfile.js` |
| 11 | Old model: completion only. Ours: completion, tools, thinking. Same blob sha256 0bdba3b32d45, 5.03 GB. Both 400 errors | `/api/show` and two refused `/api/chat` calls. Both templates read `{{ .Prompt }}`; only ours declares RENDERER and PARSER |
| 12 | 313 cases passed; the whole `npm run check` took 40.5 s | Run of 2026-12-26 after the last code change |
| 12 | 27 test files, 285 `it(` and `it.each(` blocks | Counted in `server/tests` |
| 12 | Coverage: lines 97.57, functions 96.19, statements 95.57, branches 85.76 | `server/coverage/coverage-summary.json` |
| 12 | 12 pages with no sideways scroll at 375 px | Own Playwright run, scrollWidth = 375 on each |

Numbers that move: document counts, coverage, free GPU memory and AI timings. Check them again before the viva if the project changes.
