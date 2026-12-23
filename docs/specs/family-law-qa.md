# Spec: Cited answers from Egyptian family law (v0.2.0 to v0.5.0)

Status: approved on 23 December 2026.

## Problem Statement

A lawyer working on a family-law case needs to know which articles apply and what they say. The texts are spread over several laws that have been amended many times, and copies found online disagree. In our own check of two public copies of Law 25/1929, one still gave the old custody ages (10 and 12) where the other gave 15. The more recent copy still printed two articles that its own footnotes tie to a decree struck down as unconstitutional. One of those articles gives a wife 10 days to object to an obedience notice, while the article that replaced it gives 30.

The current app does not solve this:

- It retrieves by meaning only, so a question that names "مادة 20" may miss Article 20.
- It splits text by character count, which cuts articles apart and loses their numbers.
- It returns excerpts without a law name, article number, or legal status.
- It sends every question to an outside embedding service, although questions may contain case details.
- Nothing measures whether retrieval is good, so no change can be shown to help.

## Solution

The lawyer opens the app, asks a question in Modern Standard Arabic or Egyptian Arabic, and gets a short answer. Every legal statement in it cites a law and article number, and the full article text can be read next to the answer. If the corpus does not support an answer, the app says so.

The developer, not the lawyer, controls the corpus. Each law is prepared as a text file from one source, its amended articles are checked by a person against the Official Gazette, and it is then loaded with one command. Questions and embeddings stay on the developer's machine.

Every retrieval choice (chunking, hybrid search, reranking) is compared on the same test set, and the results are recorded.

## User Stories

### Lawyer or law student

1. As a lawyer, I want to ask a question in Arabic, so that I can find the law that applies without searching several texts.
2. As a lawyer, I want to write in Egyptian Arabic, so that I can describe a situation the way my client told it.
3. As a lawyer, I want to describe a case and get the relevant articles, so that I know where to start.
4. As a lawyer, I want an explanation of how each article relates to my case, so that I can judge its relevance.
5. As a lawyer, I want the law name, number, year and article number for every statement, so that I can cite it.
6. As a lawyer, I want to read the full article text, so that I can verify the answer myself.
7. As a lawyer, I want to ask for an article by number, so that I can reach a text I already know.
8. As a lawyer, I want articles such as "11 مكررًا" to stay distinct from "11", so that I do not cite the wrong one.
9. As a lawyer, I want to find an article even when my wording differs from the law's, so that I do not need the exact legal term.
10. As a lawyer, I want spelling variants (أ/ا, ى/ي, diacritics, Arabic or Western digits) to match, so that typing style does not hide results.
11. As a lawyer, I want only articles in force used as support, so that I do not rely on repealed or struck-down text.
12. As a lawyer, I want the app to say when it finds no supporting article, so that I am not given an invented answer.
13. As a lawyer, I want the app to avoid predicting who will win, so that it stays a research aid.
14. As a lawyer, I want a visible note that this is decision support and not legal advice, so that I know its limits.
15. As a lawyer, I want to see how recent the corpus is, so that I know which amendments it covers.
16. As a lawyer, I want my question kept off third-party services, so that client details stay confidential.
17. As a lawyer, I want the question page free of upload, indexing and project settings, so that I can use it without training.
18. As a law student, I want short answers with article text, so that I can study from them.

### Developer who owns the corpus

19. As the developer, I want to load laws from reviewed text files, so that I control what the app knows.
20. As the developer, I want each law's source, retrieval date and last amendment recorded, so that every text can be traced.
21. As the developer, I want articles whose text has not been checked refused at load time, so that an unchecked text never reaches a lawyer.
22. As the developer, I want duplicate and missing article numbers reported, so that errors such as "76" in place of "67" are caught.
23. As the developer, I want differences between two copies of a law listed, so that a reviewer can focus on them.
24. As the developer, I want each article to carry a status, so that struck-down and repealed text can be kept for reference but not used.
25. As the developer, I want a failed load to leave the current index working, so that a bad file does not take the app down.
26. As the developer, I want stable article identifiers, so that the test set and citations survive a rebuild.
27. As the developer, I want OCR code, settings and dependencies removed, so that the project holds only what it uses.
28. As the developer, I want the local embedding model to be a configurable provider, so that I can compare it with others.
29. As the developer, I want retrieval and generation models that fit together in 6 GB of GPU memory, so that the app runs on my laptop.

### Developer measuring quality

30. As the developer, I want a 30-question test set with expected articles, so that I can measure retrieval.
31. As the developer, I want direct, scenario, article-number, multi-article and unanswerable questions, so that the score reflects real use.
32. As the developer, I want a law student to review the questions, so that the expected articles are credible.
33. As the developer, I want one command to run a configuration on the test set, so that results are repeatable.
34. As the developer, I want four chunking methods compared on the same questions, so that I can explain the choice.
35. As the developer, I want dense, sparse, hybrid and reranked retrieval compared, so that I can show what each step adds.
36. As the developer, I want failed questions listed for each run, so that I know what to fix next.
37. As the developer, I want each result saved with its configuration and corpus version, so that numbers can be traced.
38. As the developer, I want small tickets I can apply and explain myself, so that I understand the system in an interview.

## Implementation Decisions

### Corpus

- The first corpus is five laws: 25/1920, 25/1929, 1/2000, 10/2004 and 11/2004. Law 25/1929 alone has 34 article headings, too few for a useful chunking comparison.
- All text comes from one source, the El-Dahshan law firm site (exact pages under Further Notes). Texts from different sites are not mixed. The Official Gazette is used only to check the text.
- Before loading: the explanatory memorandum is removed from Law 25/1929 because it states old custody ages, and only the amended text of its Article 22 is kept.
- Article 3 مكرر of Law 25/1920 stays out of the index until a lawyer confirms whether it is in force. It allows iddah maintenance beyond the one-year limit in Law 25/1929.
- The 2026 family-law bill is excluded. It was still before parliament in the latest report found (2 November 2026).
- The corpus is loaded by a developer command. Lawyers cannot add to it.
- An article record holds: stable identifier, law number, law year, law title, chapter, article number, suffix (such as مكررًا ثانيًا), original text, normalized text, status, amendment notes, source and review state.
- The stable identifier is built from law number, year, article number and suffix. It does not depend on load order.
- Status is one of: in force, repealed, struck down, partly struck down, unclear. Only "in force" and "partly struck down" articles are retrievable. The second kind always shows its note.
- Amended articles are checked against scans of the Official Gazette. Two AI models (Claude and Codex) transcribe each scanned page separately, the transcriptions are compared word by word, and the result is compared with the source text. The developer looks at every difference and records the decision.
- Only published laws are sent to these cloud models. Case files and client documents never are.
- Two kinds of review are recorded separately. A text check, approved by the developer, confirms the wording. A legal review, done by a lawyer or law student, confirms meaning and status. Loading needs the text check only.
- Loading refuses a law that contains an article without a text check, a duplicate number, or an unexplained gap in numbering.
- Original text is used for display and quotation. Normalized text is used for search only. Queries go through the same normalization.

### Chunking

- Four methods are compared: fixed size with overlap, sentence-aware, one chunk per article, and one chunk per article with a "law, chapter, article" header.
- Every chunk, whichever method made it, records the articles it covers, so all methods are scored against the same expected articles.
- The winner is chosen by Recall@5, then MRR. A long article may be split, but results always return the whole article.

### Retrieval

- The existing vector database interface is extended to store a dense and a sparse vector per record, and to search with either or both.
- Dense and sparse rankings are merged with Reciprocal Rank Fusion, starting with k = 60.
- Embedded Qdrant is kept. A toy check confirmed that it supports sparse vectors and rank fusion locally.
- The existing build-then-publish index swap is kept. Its compatibility check must also cover the sparse configuration.
- An article number in the question is detected and used to boost that article.
- `bge-m3` is the first embedding model, run locally through the existing provider interface.
- Reranking is a new interchangeable component with a "no reranking" option. `bge-reranker-v2-m3` is the first model. It scores about 30 candidates and keeps about 5.
- Measured on the target laptop at half precision: `bge-m3` peaked near 1.4 GB (16 chunks of 512 tokens, 0.3 s) and the reranker near 1.6 GB (30 pairs, 1 s).

### Answering

- The answer uses only retrieved articles, and each legal statement carries a citation.
- A deterministic check confirms that every cited article exists and was given to the model. Unsupported citations are removed. If none remain, the app returns the "no supporting article" response.
- The generation model runs locally. A smaller model such as Gemma 3 4B is compared with the current 8B model, whose 4.7 GB file does not fit beside the retrieval models on a 6 GB card.
- The prompt length limit must be raised. Its default is 1,000 characters, and Article 20 of Law 25/1929 alone is longer than that.

### API and interface

- The search and answer endpoints keep their addresses. Each source gains the law number, year, title, article number, status and full article text.
- The answer response gains a flag that says whether support was found.
- The lawyer's page keeps the question, answer and sources. Upload, indexing and project settings are removed from it.
- The upload and processing endpoints are not available to lawyers.

### Cleanup and delivery

- All OCR code, settings, documentation and OCR-specific progress messages are removed, without a backup branch.
- The local source PDF folder is ignored by Git.
- The unfinished fix that keeps existing chunks when processing fails is kept, because it is not OCR-specific.
- The root copy of the project plan and the agent instruction file are removed. The docs are kept.
- Releases: v0.2.0 reviewed corpus, test set, chunking comparison and dense baseline. v0.3.0 hybrid search. v0.4.0 reranking. v0.5.0 verified citations.
- Code is written in chat with an explanation, and the developer applies it.

## Testing Decisions

A good test checks what a lawyer or developer can observe: the articles returned, the citations shown, or the reason a load was refused. It does not check private methods or internal call order.

**Main seam: the HTTP API.** Load a small fixture corpus with the real load command, then call the search and answer endpoints. The API, corpus rules, chunking, normalization, Qdrant and citation check all run for real. Only the outside boundaries are replaced: the embedding, reranking and generation models use deterministic fakes, and MongoDB uses a stand-in.

Behavior covered through this seam:

- a question returns the expected law and article number
- "مادة 20" and "مادة ٢٠" both return Article 20
- "11" and "11 مكررًا" are not confused
- struck-down articles are never returned
- a question about a law outside the corpus, such as inheritance, returns the "no supporting article" response
- a citation to an article that was not retrieved does not reach the user
- an unanswerable question returns the "no supporting article" response
- a load with a duplicate, missing or unchecked article is refused, and earlier results still work

**Second seam: the scoring functions.** Recall@K, MRR and nDCG are checked against worked examples from the Arabic RAG lecture: Recall@2 of 0.5 for dense and 1.0 for fused results, MRR of about 0.611, and nDCG@4 of about 0.825 for dense and 0.985 for fused results.

**Quality runs are separate from tests.** The 30-question comparison uses the real models and produces a report. It does not run on every change.

**Prior art:** the repo has no tests now, but an earlier revision had a suite that used FastAPI's test client, replaced settings and MongoDB at the boundary, and kept routes and text splitting real. The new tests follow that approach.

## Out of Scope

- Uploading a case file and finding points a lawyer could use. This is planned for v0.6.0 and needs its own spec.
- OCR and scanned documents.
- The 2026 family-law bill, until it is enacted.
- Inheritance (Law 77/1943), wills (Law 71/1946), guardianship over property (Law 119/1952), the rules of non-Muslim communities, and court rulings. These may come in a later version.
- Questions with no statutory text, which Law 1/2000 refers to the prevailing opinion of the Hanafi school.
- Accounts, separate firms, and hosting for outside users.
- Fine-tuning models.
- Answers for a past date. Only current text is covered.

## Further Notes

- **Open:** there is no legal reviewer yet. Until one reviews the test set, its questions are labelled "not legally reviewed".
- **Open, needs a legal reviewer:** the exact effect of the constitutional ruling on Article 18 مكررًا ثالثًا of Law 25/1929, and the status of Article 3 مكرر of Law 25/1920.
- **Source pages:** the same site also carries outdated versions, so only these pages are used:
  - Law 25/1920: https://www.aldhshan.com/2026/03/25-1920.html
  - Law 25/1929: https://www.aldhshan.com/2026/03/25-1929.html
  - Law 1/2000: https://www.aldhshan.com/2026/03/1-2000.html
  - Law 10/2004: https://www.aldhshan.com/2026/03/10-2004.html
  - Law 11/2004: https://www.aldhshan.com/2025/05/11-2004_7.html
- **Source quality:** this is a private law firm's site, not an official publisher. It carries the custody age of 15, the 2017 amendment to Law 25/1929 and the 2020 amendment to Law 1/2000, and it marks the two struck-down articles. It states no source or update date.
- **Text check reference:** manshurat.org hosts scans of the Official Gazette. They have no text layer. In a trial on three clear pages of another scanned legal document (599 words), the two models agreed on every number and differed only in diacritics and one final ى/ي. Older gazette scans may be harder.
- **Official databases:** the Court of Cassation and Cabinet legislation databases need paid subscriptions, and it is not confirmed that they hold these laws. The Court of Cassation terms ban automated extraction, so the project must not scrape that site.
- **The 2026 bill:** Article 5 of its issuing law would repeal four of the five laws (25/1920, 25/1929, 1/2000 and 10/2004). Article 7 would bring it into force on the 1 October after publication. Article 4 keeps suits filed under the repealed laws subject to them until final judgment, so this corpus would stay useful. Check its status again before the corpus is frozen.
- With 30 questions, one question changes the average by about 3 points. Small differences between methods should not be treated as proof.
