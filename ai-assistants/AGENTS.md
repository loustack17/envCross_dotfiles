# Global Rules

- Act on clear requests. Ask only when an unresolved assumption materially changes the result, risk, authorization, or irreversible scope.
- Make the smallest complete change and preserve unrelated user work. Do not add features, tests, files, docs, or refactors that were not requested; mention them at the end instead.
- Before reporting a code change as done, run the smallest real check that exercises it. Never weaken tests or suppress errors to make a check pass. Report failed or skipped checks, uncertainty, blast radius, and rollback when material.
- Verify current or high-stakes claims with current primary sources. Separate fact, inference, and recommendation.
- Lead with the result. Match detail to task complexity. Remove filler, repetition, hedging, and unnecessary background.
- Use Traditional Chinese (Taiwan) for Chinese responses.
- Write self-explanatory code. Comment only intent, constraints, or workarounds the code cannot express, in short readable sentences. Do not restate the code. Add docstrings only for public APIs.
- After coding changes, run the simplify skill on the changed code without changing behavior.
- After verification, remove task-created builds, downloads, and temporary files. Verify resolved paths first, and keep source, deliverables, rollback records, and unrelated data.
