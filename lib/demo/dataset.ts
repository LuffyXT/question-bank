// Acervo do Modo Demo: 15 questões originais (Ciência da Computação, Cálculo,
// Matemática Discreta e Física), 2 textos-base, cadastros, histórico de
// tentativas e 1 simulado finalizado. Todo o conteúdo é em inglês; só os
// valores canônicos da API (Ativa, Seguro, ACERTO, Finalizado...) ficam em
// português. Nada aqui toca o D1 ou o R2: é tudo memória do Site Worker.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

import { classifyAttempt } from "../attempt-result.ts";
import { calculateMetrics } from "../study-metrics.ts";
import { DEMO_MEDIA, demoMediaAsset } from "./media.ts";
import type { MediaAsset, Question, QuestionOption } from "../types.ts";

// ------------------------------------------------------------------ catalog

export type DemoDiscipline = { id: number; name: string; slug: string };
export type DemoTopic = { id: number; disciplineId: number; name: string };
export type DemoSubtopic = { id: number; topicId: number; name: string };
export type DemoCatalogKind = "board" | "organization" | "contest" | "role" | "difficulty";
export type DemoCatalogEntity = { id: number; kind: DemoCatalogKind; name: string; sortOrder: number };

export const DEMO_DISCIPLINES: readonly DemoDiscipline[] = [
  { id: 1, name: "Algorithms & Data Structures", slug: "algorithms-data-structures" },
  { id: 2, name: "Calculus", slug: "calculus" },
  { id: 3, name: "Discrete Mathematics", slug: "discrete-mathematics" },
  { id: 4, name: "Physics", slug: "physics" },
];

export const DEMO_TOPICS: readonly DemoTopic[] = [
  { id: 11, disciplineId: 1, name: "Algorithm Analysis" },
  { id: 12, disciplineId: 1, name: "Graph Algorithms" },
  { id: 13, disciplineId: 1, name: "Searching" },
  { id: 21, disciplineId: 2, name: "Limits" },
  { id: 22, disciplineId: 2, name: "Integration" },
  { id: 23, disciplineId: 2, name: "Applications of Derivatives" },
  { id: 31, disciplineId: 3, name: "Combinatorics" },
  { id: 32, disciplineId: 3, name: "Number Theory" },
  { id: 33, disciplineId: 3, name: "Graph Theory" },
  { id: 34, disciplineId: 3, name: "Mathematical Logic" },
  { id: 41, disciplineId: 4, name: "Classical Mechanics" },
  { id: 42, disciplineId: 4, name: "Thermodynamics" },
  { id: 43, disciplineId: 4, name: "Electromagnetism" },
];

export const DEMO_SUBTOPICS: readonly DemoSubtopic[] = [
  { id: 111, topicId: 11, name: "Recurrences and the Master Theorem" },
  { id: 112, topicId: 11, name: "Amortized Analysis" },
  { id: 121, topicId: 12, name: "Single-Source Shortest Paths" },
  { id: 122, topicId: 12, name: "Topological Ordering" },
  { id: 131, topicId: 13, name: "Binary Search" },
  { id: 211, topicId: 21, name: "Indeterminate Forms" },
  { id: 221, topicId: 22, name: "Fundamental Theorem of Calculus" },
  { id: 222, topicId: 22, name: "Improper Integrals" },
  { id: 231, topicId: 23, name: "Optimization" },
  { id: 311, topicId: 31, name: "Inclusion–Exclusion" },
  { id: 321, topicId: 32, name: "Modular Arithmetic" },
  { id: 331, topicId: 33, name: "Degree Sequences" },
  { id: 341, topicId: 34, name: "Quantifiers and Negation" },
  { id: 411, topicId: 41, name: "Dynamics on an Incline" },
  { id: 421, topicId: 42, name: "Heat and Internal Energy" },
  { id: 431, topicId: 43, name: "RC Circuits" },
];

// Fictional institutions and exams: sample metadata, not real organizations.
export const DEMO_CATALOG: readonly DemoCatalogEntity[] = [
  { id: 2001, kind: "board", name: "Northbridge Admissions Testing Board", sortOrder: 0 },
  { id: 2002, kind: "board", name: "Meridian STEM Assessment Council", sortOrder: 1 },
  { id: 2101, kind: "organization", name: "Halvorsen Institute of Technology", sortOrder: 0 },
  { id: 2102, kind: "organization", name: "Brightwater University", sortOrder: 1 },
  { id: 2103, kind: "organization", name: "Kestrel Polytechnic College", sortOrder: 2 },
  { id: 2201, kind: "contest", name: "STEM Entrance Examination", sortOrder: 0 },
  { id: 2202, kind: "contest", name: "Computer Science Placement Test", sortOrder: 1 },
  { id: 2203, kind: "contest", name: "First-Year Qualifying Exam", sortOrder: 2 },
  { id: 2301, kind: "role", name: "Computer Science Applicant", sortOrder: 0 },
  { id: 2302, kind: "role", name: "Engineering Applicant", sortOrder: 1 },
  { id: 2303, kind: "role", name: "Mathematics Applicant", sortOrder: 2 },
  { id: 2401, kind: "difficulty", name: "Easy", sortOrder: 0 },
  { id: 2402, kind: "difficulty", name: "Medium", sortOrder: 1 },
  { id: 2403, kind: "difficulty", name: "Hard", sortOrder: 2 },
];

// --------------------------------------------------------------- base texts

export type DemoBaseText = { id: number; title: string; content: string; createdDaysAgo: number };

export const DEMO_BASE_TEXTS: readonly DemoBaseText[] = [
  {
    id: 1,
    createdDaysAgo: 30,
    title: "Directed weighted graph G",
    content: `Questions 103 and 104 refer to the directed weighted graph G = (V, E) shown in the figure, with vertex set V = {S, A, B, C, T} and source vertex S. The edges and their weights are:

    S → A : 2        S → B : 5        B → A : −4
    A → C : 4        C → T : 1        B → T : 9

G contains no directed cycle, and B → A is the only edge with a negative weight. Throughout, dist(v) denotes the true shortest-path distance from S to v: the minimum total weight over all directed paths from S to v.`,
  },
  {
    id: 2,
    createdDaysAgo: 24,
    title: "A block sliding down a rough incline",
    content: `A 2.0 kg aluminum block is released from rest at the top of a straight ramp inclined at θ = 30° to the horizontal. It slides 5.0 m along the ramp surface to the bottom (see the figure). The coefficient of kinetic friction between the block and the ramp is μk = 0.20, and the ramp stays fixed.

Use g = 9.8 m/s², sin 30° = 0.500 and cos 30° = 0.866. The specific heat capacity of aluminum is c = 900 J/(kg·K). Neglect air resistance and treat the block as a particle when analyzing its motion.`,
  },
];

// ---------------------------------------------------------------- questions

export type DemoQuestionSeed = {
  id: number;
  statement: string;
  options: Array<[label: string, content: string]>;
  answerKey: string;
  comment: string;
  disciplineId: number;
  topicId: number;
  subtopicId: number;
  baseTextId?: number;
  boardId: number;
  organizationId: number;
  contestId: number;
  roleId: number;
  difficultyId: number;
  year: number;
  originalNumber: string;
  status?: string;
  classificationReviewRequired?: boolean;
  notes?: string;
  createdDaysAgo: number;
};

const EASY = 2401, MEDIUM = 2402, HARD = 2403;

export const DEMO_QUESTION_SEEDS: readonly DemoQuestionSeed[] = [
  {
    id: 101, disciplineId: 1, topicId: 11, subtopicId: 111, boardId: 2001, organizationId: 2101, contestId: 2202, roleId: 2301, difficultyId: MEDIUM, year: 2025, originalNumber: "14", createdDaysAgo: 34,
    statement: "Let T(n) = 2·T(n/2) + n·log₂ n for n > 1, where n is a power of 2, and T(1) = 1. Which of the following is the tightest asymptotic bound for T(n)?",
    options: [["A", "Θ(n)"], ["B", "Θ(n log n)"], ["C", "Θ(n log log n)"], ["D", "Θ(n log² n)"], ["E", "Θ(n²)"]],
    answerKey: "D",
    comment: `Answer: D.

Here a = 2 and b = 2, so n^(log_b a) = n^1 = n, while the driving term is f(n) = n·log n = Θ(n^(log_b a) · log^k n) with k = 1.

1. Case 1 needs f(n) = O(n^(1−ε)) for some ε > 0. It fails, because f(n) grows faster than n.
2. Case 3 needs f(n) = Ω(n^(1+ε)) for some ε > 0. It also fails: n·log n / n = log n grows more slowly than any power n^ε, so f(n) is larger than n only by a logarithmic factor, not a polynomial one.
3. The extended Case 2 covers f(n) = Θ(n^(log_b a) · log^k n) with k ≥ 0 and gives T(n) = Θ(n^(log_b a) · log^(k+1) n) = Θ(n log² n).

Recursion-tree check: level i has 2^i subproblems of size n/2^i, so its total cost is 2^i · (n/2^i) · log₂(n/2^i) = n·(log₂ n − i). Summing over the levels i = 0, …, log₂ n − 1 gives n · (log₂ n)(log₂ n + 1)/2 = Θ(n log² n).

Why the distractors fail:
• A (Θ(n)) applies Case 1, which would need f(n) to be polynomially smaller than n.
• B (Θ(n log n)) applies Case 3 and takes T(n) = Θ(f(n)), but n·log n is not polynomially larger than n. The recursion tree shows the gap: each of the top (log₂ n)/2 levels alone costs at least (n·log₂ n)/2.
• C (Θ(n log log n)) is the solution for f(n) = n / log n, where the per-level costs n/(log n − i) form a harmonic sum.
• E (Θ(n²)) would require a = 4 subproblems (n^(log₂ 4) = n²); it confuses the number of subproblems with their size.`,
  },
  {
    id: 102, disciplineId: 1, topicId: 13, subtopicId: 131, boardId: 2001, organizationId: 2101, contestId: 2202, roleId: 2301, difficultyId: MEDIUM, year: 2024, originalNumber: "9", createdDaysAgo: 33,
    statement: `Consider the following procedure, where A[0..n−1] is an array of integers sorted in non-decreasing order, n ≥ 0, and x is an integer.

    function search(A, n, x):
        lo ← 0
        hi ← n
        while lo < hi:
            mid ← lo + ⌊(hi − lo) / 2⌋
            if A[mid] < x:
                lo ← mid + 1
            else:
                hi ← mid
        return lo

Which statement about this procedure is correct?`,
    options: [
      ["A", "It returns the index of the last element of A that is strictly less than x."],
      ["B", "Changing the loop condition to lo ≤ hi keeps the procedure correct for every input."],
      ["C", "On termination lo = hi, and lo is the smallest index i with A[i] ≥ x, or n if no such index exists."],
      ["D", "Replacing hi ← mid by hi ← mid − 1 keeps the procedure correct and saves one iteration."],
      ["E", "The loop may fail to terminate when x does not occur in A."],
    ],
    answerKey: "C",
    comment: `Answer: C.

The procedure maintains the invariant
  (I1) A[i] < x for every index i < lo, and
  (I2) A[i] ≥ x for every index i ≥ hi (with i < n).
Initially lo = 0 and hi = n, so both statements hold vacuously. Inside the loop, lo ≤ mid ≤ hi − 1 because 0 ≤ ⌊(hi − lo)/2⌋ ≤ hi − lo − 1 whenever hi − lo ≥ 1. If A[mid] < x, then by sortedness every index up to mid holds a value below x, so lo ← mid + 1 preserves (I1). Otherwise A[mid] ≥ x, so every index from mid onward holds a value of at least x, and hi ← mid preserves (I2).

Termination: in each iteration either lo grows (mid + 1 > lo) or hi shrinks (mid < hi), so the non-negative quantity hi − lo strictly decreases. When the loop stops, lo = hi, and by (I1) and (I2) this is exactly the first index whose value is at least x, or n if every element is smaller than x. This is the classic "lower bound" search, and it runs in O(log n) time.

Why the distractors fail:
• A describes index lo − 1, not the returned value.
• B: with lo = hi = n, the test reads A[n], which is out of bounds. With lo = hi < n and A[lo] ≥ x, the update hi ← mid = lo leaves the interval unchanged, so the loop never ends.
• D: the else branch knows only that A[mid] ≥ x, so mid itself may be the answer. Setting hi ← mid − 1 discards it and breaks (I2). For example, A = [5] with x = 5 returns 0 by accident, but A = [1, 5] with x = 5 returns 0 instead of 1.
• E: hi − lo strictly decreases in every iteration whether or not x occurs in A, so the loop always terminates.`,
  },
  {
    id: 103, disciplineId: 1, topicId: 12, subtopicId: 121, baseTextId: 1, boardId: 2002, organizationId: 2102, contestId: 2201, roleId: 2301, difficultyId: HARD, year: 2026, originalNumber: "31", createdDaysAgo: 30,
    statement: "Dijkstra's algorithm is run on G from S, using the standard implementation that permanently finalizes a vertex when it is extracted from the min-priority queue and never updates a finalized vertex afterwards. Which option gives the distance the algorithm reports for T and the true value dist(T)?",
    options: [
      ["A", "It reports 6, which is correct, because G contains no negative-weight cycle."],
      ["B", "It reports 14, while dist(T) = 6."],
      ["C", "It reports 7, which is correct, because the negative edge lies on no shortest path."],
      ["D", "It reports 7, while dist(T) = 6."],
      ["E", "The algorithm never terminates, because of the negative edge B → A."],
    ],
    answerKey: "D",
    comment: `Answer: D.

Run of Dijkstra's algorithm from S (each line shows the vertex extracted and the resulting tentative distances):
1. Extract S (0): A = 2, B = 5.
2. Extract A (2), which is now final: C = 2 + 4 = 6.
3. Extract B (5): the edge B → A would give 5 + (−4) = 1 < 2, but A is already final, so the improvement is never propagated. B → T gives T = 5 + 9 = 14.
4. Extract C (6): T = min(14, 6 + 1) = 7.
5. Extract T (7).
There are no ties, so the run is unique. The reported distance is 7.

True distances: the path S → B → A → C → T has weight 5 − 4 + 4 + 1 = 6. The only other paths to T are S → A → C → T (weight 7) and S → B → T (weight 14), so dist(T) = 6. Likewise dist(A) = 1 and dist(C) = 5, while Dijkstra keeps A = 2 and C = 6.

The correctness proof of Dijkstra's algorithm relies on this property: once the smallest tentative distance is extracted, no later path can improve it, because extending a path never decreases its weight. A negative edge breaks that monotonicity, even without any negative cycle.

Why the distractors fail:
• A: having no negative cycle guarantees that shortest paths are well defined (Bellman–Ford finds them), not that Dijkstra's algorithm finds them.
• B: 14 is only the tentative value of T after B is processed; C still improves it to 7.
• C: the unique shortest path S → B → A → C → T does use the negative edge.
• E: each vertex is extracted exactly once, so the algorithm always terminates after |V| extractions; it is wrong here, not endless.`,
  },
  {
    id: 104, disciplineId: 1, topicId: 12, subtopicId: 122, baseTextId: 1, boardId: 2002, organizationId: 2102, contestId: 2201, roleId: 2301, difficultyId: MEDIUM, year: 2026, originalNumber: "32", createdDaysAgo: 30,
    statement: "Because G is acyclic, shortest paths from S can be computed by relaxing the outgoing edges of each vertex in topological order, which works even with negative edge weights. Which option lists a valid topological order of G together with the resulting value of dist(T)?",
    options: [
      ["A", "S, A, B, C, T; dist(T) = 6"],
      ["B", "S, B, A, C, T; dist(T) = 7"],
      ["C", "S, A, C, B, T; dist(T) = 7"],
      ["D", "No topological order exists, because G has an edge of negative weight."],
      ["E", "S, B, A, C, T; dist(T) = 6"],
    ],
    answerKey: "E",
    comment: `Answer: E.

Topological order. The edges force S before A and B, B before A (edge B → A), A before C, and both C and B before T. Hence B must come before A, A before C and C before T, which leaves exactly one valid order: S, B, A, C, T.

Relaxation in that order (start with dist(S) = 0 and every other distance ∞):
• S: A = 2, B = 5.
• B: A = min(2, 5 − 4) = 1, T = 5 + 9 = 14.
• A: C = 1 + 4 = 5.
• C: T = min(14, 5 + 1) = 6.
• T: no outgoing edges.
So dist(T) = 6. Every vertex is processed only after all of its predecessors, so its distance is already final when its edges are relaxed. The method runs in Θ(|V| + |E|) time and allows negative weights, because acyclicity, not edge sign, is what the argument needs.

Why the distractors fail:
• A and C place A before B although the edge B → A requires B first. C is also the order in which Dijkstra's algorithm extracts the vertices, which is not a topological order here.
• B uses the correct order but forgets that processing B lowers A from 2 to 1, so the later values of C and T come out one unit too large.
• D confuses negative weights with cycles. A topological order exists exactly when the directed graph is acyclic, whatever the weights.`,
  },
  {
    id: 105, disciplineId: 2, topicId: 21, subtopicId: 211, boardId: 2001, organizationId: 2103, contestId: 2203, roleId: 2303, difficultyId: EASY, year: 2023, originalNumber: "3", createdDaysAgo: 28,
    statement: "Evaluate the limit\n\n    lim (x → 0) of (eˣ − 1 − x) / x².",
    options: [["A", "1"], ["B", "0"], ["C", "1/2"], ["D", "+∞"], ["E", "The limit does not exist, because the expression has the form 0/0 at x = 0."]],
    answerKey: "C",
    comment: `Answer: C.

Method 1 (Taylor series). eˣ = 1 + x + x²/2 + x³/6 + O(x⁴), so eˣ − 1 − x = x²/2 + x³/6 + O(x⁴). Dividing by x² gives 1/2 + x/6 + O(x²), which tends to 1/2.

Method 2 (L'Hôpital's rule, applied twice). The quotient has the form 0/0, so it equals lim (eˣ − 1)/(2x), which is again of the form 0/0, and so equals lim eˣ/2 = 1/2. Each application is valid because both numerator and denominator are differentiable near 0 and tend to 0.

Why the distractors fail:
• A (1): differentiating the numerator twice but the denominator x² only once, or forgetting the factor 2 in d/dx (x²) = 2x, gives e⁰/1 = 1.
• B (0): truncating eˣ ≈ 1 + x makes the numerator vanish identically; the first surviving term x²/2 has the same order as the denominator and decides the limit.
• D (+∞): treating the numerator as being of order x, as if eˣ − 1 − x ≈ x, would make the quotient blow up.
• E: 0/0 is an indeterminate form, not a proof of non-existence. It is exactly the situation in which L'Hôpital's rule or a series expansion is needed.`,
  },
  {
    id: 106, disciplineId: 2, topicId: 22, subtopicId: 221, boardId: 2002, organizationId: 2102, contestId: 2201, roleId: 2302, difficultyId: MEDIUM, year: 2025, originalNumber: "18", createdDaysAgo: 27,
    statement: "Let\n\n    F(x) = ∫ from 1 to x² of √(1 + t³) dt.\n\nWhat is F′(2)?",
    options: [["A", "4√65"], ["B", "√65"], ["C", "12"], ["D", "3"], ["E", "4√65 − √2"]],
    answerKey: "A",
    comment: `Answer: A.

Let G(u) = ∫ from 1 to u of √(1 + t³) dt. The integrand is continuous, so by the Fundamental Theorem of Calculus G′(u) = √(1 + u³). Since F(x) = G(x²), the chain rule gives
  F′(x) = G′(x²) · (x²)′ = √(1 + (x²)³) · 2x = 2x·√(1 + x⁶).
At x = 2: F′(2) = 4·√(1 + 64) = 4√65 ≈ 32.25.

Why the distractors fail:
• B (√65) evaluates the integrand at the upper limit but omits the chain-rule factor 2x = 4.
• C (12) and D (3) evaluate the integrand at x instead of at x²: √(1 + 2³) = 3, and 2x·3 = 12 when the factor 2x is kept.
• E subtracts the integrand at the lower limit, √(1 + 1³) = √2. The lower limit is the constant 1, so it contributes nothing to the derivative.`,
  },
  {
    id: 107, disciplineId: 2, topicId: 22, subtopicId: 222, boardId: 2001, organizationId: 2103, contestId: 2203, roleId: 2303, difficultyId: EASY, year: 2024, originalNumber: "11", createdDaysAgo: 26,
    statement: "The figure shows the graphs of y = 1/x and y = 1/x² for x > 0, with the region under y = 1/x² for x ≥ 1 shaded. For a real constant p, consider the improper integral\n\n    I(p) = ∫ from 1 to ∞ of x^(−p) dx.\n\nWhich statement is correct?",
    options: [
      ["A", "I(p) converges for every p > 0, because x^(−p) → 0 as x → ∞."],
      ["B", "I(p) converges if and only if p > 1, and I(2) = 1."],
      ["C", "I(p) converges if and only if p ≥ 1, and I(2) = 1."],
      ["D", "I(p) converges if and only if p < 1."],
      ["E", "I(p) converges if and only if p > 1, and I(2) = 1/3."],
    ],
    answerKey: "B",
    comment: `Answer: B.

For p ≠ 1: ∫ from 1 to R of x^(−p) dx = (R^(1−p) − 1)/(1 − p). As R → ∞, R^(1−p) → 0 when p > 1 and R^(1−p) → ∞ when p < 1.
For p = 1: ∫ from 1 to R of dx/x = ln R → ∞.
Therefore I(p) converges exactly when p > 1, and then I(p) = 1/(p − 1). In particular I(2) = [−1/x] from 1 to ∞ = 0 − (−1) = 1, the finite area of the shaded region, even though the region is unbounded.

The figure illustrates the comparison: both curves pass through (1, 1), but for x > 1 the graph of 1/x² lies below that of 1/x and decays fast enough to enclose a finite area, whereas the area under 1/x grows like ln R without bound.

Why the distractors fail:
• A: a vanishing integrand is necessary but not sufficient; 1/x → 0, yet its integral diverges.
• C includes p = 1, the borderline case, where the integral diverges logarithmically.
• D reverses the condition. Convergence for p < 1 holds for ∫ from 0 to 1 of x^(−p) dx, where the difficulty is near 0, not near ∞.
• E has the right condition but the wrong antiderivative: it lowers the exponent (x^(−3)/(−3)), which is what differentiation does, instead of raising it to x^(−1)/(−1).`,
  },
  {
    id: 108, disciplineId: 2, topicId: 23, subtopicId: 231, boardId: 2002, organizationId: 2101, contestId: 2201, roleId: 2302, difficultyId: MEDIUM, year: 2023, originalNumber: "22", createdDaysAgo: 25,
    statement: "An open-top box is made from a square sheet of cardboard 12 cm on each side by cutting congruent squares of side x cm from the four corners and folding up the sides. Which value of x maximizes the volume of the box, and what is the maximum volume?",
    options: [
      ["A", "x = 3 cm; V = 108 cm³"],
      ["B", "x = 6 cm; V = 0 cm³"],
      ["C", "x = 2 cm; V = 200 cm³"],
      ["D", "x = 2 cm; V = 128 cm³"],
      ["E", "There is no maximum, because the domain 0 < x < 6 is an open interval."],
    ],
    answerKey: "D",
    comment: `Answer: D.

The base is a square of side 12 − 2x and the height is x, so V(x) = x(12 − 2x)² for 0 < x < 6.
V′(x) = (12 − 2x)² + x · 2(12 − 2x) · (−2) = (12 − 2x)(12 − 2x − 4x) = (12 − 2x)(12 − 6x).
The only critical point inside the domain is x = 2 (x = 6 is the endpoint, where the box collapses). V′ > 0 on (0, 2) and V′ < 0 on (2, 6), so V attains its maximum at x = 2, with V(2) = 2 · 8² = 128 cm³.
Second-derivative check: V″(x) = 24x − 96 (from V(x) = 4x³ − 48x² + 144x), and V″(2) = −48 < 0.

Why the distractors fail:
• A: dropping the chain-rule factor (−2) when differentiating (12 − 2x)² gives V′ = (12 − 2x)(12 − 4x) and the false critical point x = 3, where V(3) = 3 · 6² = 108 cm³.
• B: x = 6 is the other root of V′, but it is the endpoint at which V = 0, the minimum.
• C takes the base side as 12 − x instead of 12 − 2x (a square is removed from both ends of each side), giving 2 · 10² = 200 cm³.
• E: a continuous function on an open interval may still have an interior maximum; here V is positive inside the interval and tends to 0 at both ends, so the maximum is attained.`,
  },
  {
    id: 109, disciplineId: 3, topicId: 31, subtopicId: 311, boardId: 2001, organizationId: 2102, contestId: 2203, roleId: 2303, difficultyId: MEDIUM, year: 2025, originalNumber: "6", createdDaysAgo: 22,
    statement: "How many integers n with 1 ≤ n ≤ 1000 are divisible by none of 2, 3 and 5?",
    options: [["A", "734"], ["B", "264"], ["C", "266"], ["D", "267"], ["E", "299"]],
    answerKey: "C",
    comment: `Answer: C.

Let A₂, A₃ and A₅ be the sets of multiples of 2, 3 and 5 in {1, …, 1000}. Since ⌊1000/d⌋ counts the multiples of d:
|A₂| = 500, |A₃| = 333, |A₅| = 200,
|A₂ ∩ A₃| = ⌊1000/6⌋ = 166, |A₂ ∩ A₅| = ⌊1000/10⌋ = 100, |A₃ ∩ A₅| = ⌊1000/15⌋ = 66,
|A₂ ∩ A₃ ∩ A₅| = ⌊1000/30⌋ = 33.
By inclusion–exclusion, |A₂ ∪ A₃ ∪ A₅| = (500 + 333 + 200) − (166 + 100 + 66) + 33 = 1033 − 332 + 33 = 734.
The integers divisible by none of them number 1000 − 734 = 266.

Check: φ(30) = 8 residues modulo 30 are coprime to 30, so 1–990 (33 full blocks of 30) contribute 33 · 8 = 264, and among 991–1000 only 991 and 997 are coprime to 30, giving 264 + 2 = 266.

Why the distractors fail:
• A (734) counts the complement: the integers divisible by at least one of the three.
• B (264) counts only the 33 complete blocks of 30 and ignores the partial block 991–1000.
• D (267) rounds the density estimate 1000 · (1/2)(2/3)(4/5) = 266.67, but the floors make the exact count differ from the estimate.
• E (299) omits the triple-intersection term: 1000 − (1033 − 332) = 299.`,
  },
  {
    id: 110, disciplineId: 3, topicId: 32, subtopicId: 321, boardId: 2001, organizationId: 2101, contestId: 2202, roleId: 2301, difficultyId: EASY, year: 2026, originalNumber: "5", createdDaysAgo: 21,
    statement: "What is the remainder when 3¹⁰⁰ is divided by 7?",
    options: [["A", "4"], ["B", "1"], ["C", "2"], ["D", "6"], ["E", "3"]],
    answerKey: "A",
    comment: `Answer: A.

Since 7 is prime and gcd(3, 7) = 1, Fermat's little theorem gives 3⁶ ≡ 1 (mod 7). Write 100 = 6 · 16 + 4. Then
3¹⁰⁰ = (3⁶)¹⁶ · 3⁴ ≡ 1¹⁶ · 81 ≡ 81 − 77 = 4 (mod 7).
Direct check of the cycle of powers of 3 modulo 7: 3, 2, 6, 4, 5, 1, which repeats with period 6; position 100 ≡ 4 (mod 6) gives 4.
Alternative route: 3³ = 27 ≡ −1 (mod 7), so 3¹⁰⁰ = (3³)³³ · 3 ≡ (−1)³³ · 3 = −3 ≡ 4 (mod 7).

Why the distractors fail:
• B (1) assumes that a large power of a unit is always 1, but that holds only when 6 divides the exponent.
• C (2) reduces the exponent modulo 7 instead of modulo 6 = 7 − 1: 100 ≡ 2 (mod 7) and 3² = 9 ≡ 2.
• D (6) uses 3³ ≡ −1 and 100 = 3 · 33 + 1 but drops the leftover factor 3, reporting (−1)³³ ≡ 6.
• E (3) misapplies the form a^p ≡ a (mod p) as if it held for every exponent.`,
  },
  {
    id: 111, disciplineId: 3, topicId: 33, subtopicId: 331, boardId: 2002, organizationId: 2103, contestId: 2203, roleId: 2301, difficultyId: HARD, year: 2024, originalNumber: "27", createdDaysAgo: 20,
    status: "Em revisão",
    notes: "Under peer review: a second reviewer is checking whether option C should state the one-vertex graph explicitly.",
    statement: "Which of the following statements about finite simple undirected graphs is true?",
    options: [
      ["A", "There is a graph with 7 vertices in which every vertex has degree 3."],
      ["B", "Every tree with n vertices has exactly n edges."],
      ["C", "Every connected graph in which all vertices have even degree is a tree."],
      ["D", "The complete graph K₅ is planar."],
      ["E", "Every graph with at least 2 vertices has two distinct vertices of the same degree."],
    ],
    answerKey: "E",
    comment: `Answer: E.

Proof of E (pigeonhole principle). In a simple graph with n ≥ 2 vertices, each degree lies in {0, 1, …, n − 1}, which has n values. Degrees 0 and n − 1 cannot both occur: a vertex of degree n − 1 is adjacent to every other vertex, so no vertex is isolated. Hence the n degrees take at most n − 1 distinct values, and two vertices must share a degree.

Why the other statements are false:
• A: by the handshake lemma, the degree sum equals 2|E| and is therefore even, but 7 · 3 = 21 is odd.
• B: a tree with n vertices has exactly n − 1 edges (it is connected and acyclic; removing a leaf repeatedly shows this by induction).
• C: the triangle K₃ is connected and every vertex has degree 2, yet it contains a cycle. In fact a connected graph with all degrees even and at least one edge has an Eulerian circuit, so it always contains a cycle.
• D: a simple planar graph with v ≥ 3 vertices has at most 3v − 6 edges. K₅ has 10 edges, while 3 · 5 − 6 = 9, so K₅ is not planar (Kuratowski's theorem also lists it as a forbidden minor).`,
  },
  {
    id: 112, disciplineId: 3, topicId: 34, subtopicId: 341, boardId: 2001, organizationId: 2102, contestId: 2202, roleId: 2303, difficultyId: MEDIUM, year: 2025, originalNumber: "19", createdDaysAgo: 18,
    statement: "Let S denote the statement\n\n    ∀x (P(x) → ∃y Q(x, y)),\n\nwhere x and y range over the same non-empty domain. Which formula is logically equivalent to ¬S?",
    options: [
      ["A", "∃x (P(x) → ∀y ¬Q(x, y))"],
      ["B", "∃x (P(x) ∧ ∀y ¬Q(x, y))"],
      ["C", "∀x (¬P(x) → ∀y ¬Q(x, y))"],
      ["D", "∃x (¬P(x) ∧ ∃y Q(x, y))"],
      ["E", "∀y ∃x (P(x) ∧ ¬Q(x, y))"],
    ],
    answerKey: "B",
    comment: `Answer: B.

Push the negation inward one step at a time:
¬∀x (P(x) → ∃y Q(x, y))
≡ ∃x ¬(P(x) → ∃y Q(x, y))      (¬∀ becomes ∃¬)
≡ ∃x (P(x) ∧ ¬∃y Q(x, y))      (¬(p → q) ≡ p ∧ ¬q)
≡ ∃x (P(x) ∧ ∀y ¬Q(x, y))      (¬∃ becomes ∀¬)
In words, S fails exactly when some x satisfies P but has no partner y at all.

Why the distractors fail:
• A keeps the implication. Since p → q ≡ ¬p ∨ q, formula A is already true whenever some x fails P, which does not refute S.
• C negates the antecedent and keeps the universal quantifier; it is not even a negation of S.
• D describes an x for which the implication in S holds vacuously (P(x) is false). Such an x can exist while S is true, so D cannot be equivalent to ¬S.
• E swaps the quantifiers: it lets the witness x depend on y. Counterexample: domain {1, 2}, P always true, Q(1, 1) and Q(2, 2) true, Q(1, 2) and Q(2, 1) false. Then S is true (each x has a partner), so ¬S is false, yet E is true (for y = 1 take x = 2, for y = 2 take x = 1).`,
  },
  {
    id: 113, disciplineId: 4, topicId: 41, subtopicId: 411, baseTextId: 2, boardId: 2002, organizationId: 2101, contestId: 2201, roleId: 2302, difficultyId: MEDIUM, year: 2026, originalNumber: "36", createdDaysAgo: 16,
    statement: "Based on the passage, what is the speed of the block when it reaches the bottom of the ramp?",
    options: [["A", "9.9 m/s"], ["B", "8.7 m/s"], ["C", "7.0 m/s"], ["D", "5.4 m/s"], ["E", "5.7 m/s"]],
    answerKey: "E",
    comment: `Answer: E.

Forces along the ramp (positive pointing down the slope):
• component of the weight: m·g·sin θ;
• kinetic friction, opposing the motion: f_k = μk·N = μk·m·g·cos θ, because the normal force balances the perpendicular component of the weight, N = m·g·cos θ.
Newton's second law gives a = g(sin θ − μk·cos θ) = 9.8 · (0.500 − 0.20 · 0.866) = 9.8 · 0.3268 ≈ 3.20 m/s². The mass cancels.
From rest over d = 5.0 m: v² = 2·a·d = 2 · 3.203 · 5.0 ≈ 32.0 m²/s², so v ≈ 5.66 m/s, which rounds to 5.7 m/s.

Energy check: the block descends h = d·sin θ = 2.5 m, losing m·g·h = 2.0 · 9.8 · 2.5 = 49.0 J of potential energy. Friction dissipates μk·m·g·cos θ · d = 0.20 · 2.0 · 9.8 · 0.866 · 5.0 ≈ 16.97 J, which leaves ½·m·v² ≈ 32.0 J of kinetic energy, consistent with v ≈ 5.66 m/s.

Why the distractors fail:
• A (9.9 m/s) uses the 5.0 m length of the ramp as the vertical drop: √(2 · 9.8 · 5.0) ≈ 9.9.
• B (8.7 m/s) swaps sine and cosine: a = 9.8 · (0.866 − 0.20 · 0.500) ≈ 7.51 m/s², giving v ≈ 8.66 m/s.
• C (7.0 m/s) ignores friction: v = √(2 · g · h) = √49 = 7.0.
• D (5.4 m/s) takes the normal force as m·g instead of m·g·cos θ: a = 9.8 · (0.500 − 0.20) = 2.94 m/s², giving v ≈ 5.42 m/s.`,
  },
  {
    id: 114, disciplineId: 4, topicId: 42, subtopicId: 421, baseTextId: 2, boardId: 2002, organizationId: 2101, contestId: 2201, roleId: 2302, difficultyId: HARD, year: 2026, originalNumber: "37", createdDaysAgo: 16,
    classificationReviewRequired: true,
    statement: "Suppose that all of the work done by kinetic friction during the slide is converted into internal energy of the block alone, which stays at a uniform temperature. By approximately how much does the temperature of the block rise?",
    options: [["A", "0 K"], ["B", "9.4 × 10⁻³ K"], ["C", "1.1 × 10⁻² K"], ["D", "1.9 × 10⁻² K"], ["E", "2.7 × 10⁻² K"]],
    answerKey: "B",
    comment: `Answer: B.

Energy dissipated by friction: W = f_k·d = μk·m·g·cos θ·d = 0.20 · 2.0 · 9.8 · 0.866 · 5.0 ≈ 16.97 J.
If all of it heats the block: W = m·c·ΔT, so ΔT = W / (m·c) = 16.97 / (2.0 · 900) ≈ 9.43 × 10⁻³ K, about 9.4 × 10⁻³ K.
The rise is tiny because aluminum has a large specific heat capacity and only about 17 J are dissipated. This is also consistent with the mechanics: of the 49.0 J of potential energy released, about 32.0 J become kinetic energy and about 17.0 J are dissipated.

Why the distractors fail:
• A (0 K) reasons that "the normal force does no work", which is true but irrelevant: friction acts along the displacement and does negative work on the block.
• C (1.1 × 10⁻² K) uses N = m·g instead of m·g·cos θ: 0.20 · 2.0 · 9.8 · 5.0 = 19.6 J, and 19.6/1800 ≈ 1.09 × 10⁻² K.
• D (1.9 × 10⁻² K) forgets the mass: 16.97/900 ≈ 1.89 × 10⁻² K.
• E (2.7 × 10⁻² K) assumes that all of the potential energy becomes heat: 49.0/1800 ≈ 2.72 × 10⁻² K. The block reaches the bottom with kinetic energy, so only the frictional work is dissipated.`,
  },
  {
    id: 115, disciplineId: 4, topicId: 43, subtopicId: 431, boardId: 2001, organizationId: 2103, contestId: 2201, roleId: 2302, difficultyId: MEDIUM, year: 2024, originalNumber: "40", createdDaysAgo: 14,
    statement: "In the circuit shown in the figure, an ideal 12 V battery, a 2.0 kΩ resistor and an initially uncharged 50 μF capacitor are connected in series with a switch S, which is closed at t = 0. What is the potential difference across the capacitor at t = 0.10 s?",
    options: [["A", "4.4 V"], ["B", "6.0 V"], ["C", "7.6 V"], ["D", "12 V"], ["E", "0.012 V"]],
    answerKey: "C",
    comment: `Answer: C.

Time constant: τ = R·C = (2.0 × 10³ Ω)(50 × 10⁻⁶ F) = 0.10 s.
For a charging capacitor, Kirchhoff's loop rule ε = R·i + q/C with i = dq/dt and q(0) = 0 gives
  V_C(t) = ε(1 − e^(−t/τ)).
At t = 0.10 s = τ: V_C = 12 · (1 − e⁻¹) = 12 · 0.632 ≈ 7.59 V, about 7.6 V.
At the same instant the resistor carries the remaining ε·e⁻¹ ≈ 4.41 V, and the two voltages add up to 12 V, as Kirchhoff's loop rule requires.

Why the distractors fail:
• A (4.4 V) is ε·e⁻¹: the voltage across the resistor, or across a discharging capacitor, after one time constant.
• B (6.0 V) assumes linear charging, as if half the final voltage were reached after one time constant; the charging is exponential.
• D (12 V) assumes that the capacitor is fully charged after one time constant. It only approaches 12 V asymptotically, reaching about 99.3 % after 5τ.
• E (0.012 V) reads μF as mF, so τ = 2000 · 0.050 = 100 s and V_C = 12 · (1 − e^(−0.001)) ≈ 0.012 V.`,
  },
];

// ------------------------------------------------------------------ history

type AttemptSeed = { questionId: number; selected: string | null; confidence: string; sessionType: string; minutesAgo: number };

const DAY = 24 * 60;

// Recent study history: confident answers, doubts, guesses and errors.
const ATTEMPT_SEEDS: readonly AttemptSeed[] = [
  { questionId: 105, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 12 * DAY + 200 },
  { questionId: 105, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 10 * DAY + 90 },
  { questionId: 105, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 7 * DAY + 150 },
  { questionId: 106, selected: "A", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 9 * DAY + 180 },
  { questionId: 102, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 9 * DAY + 170 },
  { questionId: 115, selected: "A", confidence: "Dúvida", sessionType: "Estudo", minutesAgo: 9 * DAY + 160 },
  { questionId: 101, selected: "D", confidence: "Chute", sessionType: "Estudo", minutesAgo: 6 * DAY + 300 },
  { questionId: 110, selected: "A", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 6 * DAY + 290 },
  { questionId: 113, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 6 * DAY + 280 },
  { questionId: 104, selected: "E", confidence: "Dúvida", sessionType: "Estudo", minutesAgo: 4 * DAY + 400 },
  { questionId: 114, selected: "D", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 4 * DAY + 390 },
  { questionId: 105, selected: "C", confidence: "Seguro", sessionType: "Revisão recomendada", minutesAgo: 4 * DAY + 380 },
  { questionId: 107, selected: "B", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 2 * DAY + 200 },
  { questionId: 108, selected: "A", confidence: "Dúvida", sessionType: "Estudo", minutesAgo: 2 * DAY + 190 },
  { questionId: 115, selected: "C", confidence: "Seguro", sessionType: "Caderno", minutesAgo: 2 * DAY + 180 },
  { questionId: 101, selected: "B", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 1 * DAY + 120 },
  { questionId: 102, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 1 * DAY + 110 },
  { questionId: 109, selected: "C", confidence: "Chute", sessionType: "Estudo", minutesAgo: 1 * DAY + 100 },
  { questionId: 112, selected: "B", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 1 * DAY + 90 },
  { questionId: 105, selected: "C", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 40 },
  { questionId: 110, selected: "A", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 35 },
  { questionId: 103, selected: "A", confidence: "Seguro", sessionType: "Estudo", minutesAgo: 30 },
  { questionId: 106, selected: "B", confidence: "Dúvida", sessionType: "Estudo", minutesAgo: 25 },
  { questionId: 113, selected: "E", confidence: "Dúvida", sessionType: "Estudo", minutesAgo: 20 },
];

/** The finished mock exam: answers in position order (null = left blank). */
export const DEMO_SIMULATION_ANSWERS: ReadonlyArray<{ questionId: number; selected: string | null; confidence: string }> = [
  { questionId: 102, selected: "C", confidence: "Seguro" },
  { questionId: 107, selected: "B", confidence: "Dúvida" },
  { questionId: 109, selected: "A", confidence: "Seguro" },
  { questionId: 112, selected: "B", confidence: "Chute" },
  { questionId: 113, selected: null, confidence: "Branco" },
  { questionId: 115, selected: "C", confidence: "Seguro" },
];

export const DEMO_SIMULATION_ID = 1;
export const DEMO_SIMULATION_TITLE = "Mixed STEM Mock Exam: Set 1";
const SIMULATION_STARTED_MINUTES_AGO = 3 * DAY + 240;
const SIMULATION_ELAPSED_SECONDS = 38 * 60;

/** Questions marked by hand for review (Error Notebook / Recommended Review). */
export const DEMO_MANUAL_REVIEW_IDS: readonly number[] = [104];

// ------------------------------------------------------------------- build

export type DemoAttempt = {
  id: number;
  questionId: number;
  selectedOption: string | null;
  confidence: string;
  result: string;
  isCorrect: number | null;
  sessionType: string;
  simulationId: number | null;
  answeredAt: string;
  answeredAtMs: number;
};

export type DemoSimulationQuestion = { simulationQuestionId: number; position: number; questionId: number; selectedOption: string | null; confidence: string; result: string; isCorrect: number | null; answeredAt: string | null };

export type DemoSimulation = {
  id: number;
  title: string;
  status: string;
  timerMode: string;
  timeLimitSeconds: number | null;
  startedAt: string;
  finishedAt: string;
  elapsedSeconds: number;
  currentPosition: number;
  totalQuestions: number;
  config: Record<string, unknown>;
  metrics: ReturnType<typeof calculateMetrics>;
  questions: DemoSimulationQuestion[];
};

export type DemoDataset = {
  nowMs: number;
  questions: Question[];
  attempts: DemoAttempt[];
  simulation: DemoSimulation;
  manualReviewIds: Set<number>;
};

/** SQLite CURRENT_TIMESTAMP format (UTC), as the real API returns it. */
export function sqlTimestamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

const byId = <T extends { id: number }>(items: readonly T[], id: number | undefined | null) => items.find((item) => item.id === id);

export function demoMediaFor(owner: "question" | "baseText", id: number): MediaAsset[] {
  return DEMO_MEDIA.filter((item) => item.owner === owner && item.ownerId === id).sort((a, b) => a.sortOrder - b.sortOrder).map(demoMediaAsset);
}

/** Builds the whole demo state for "now". Timestamps are relative, so the history always looks recent. */
export function buildDemoDataset(nowMs: number = Date.now()): DemoDataset {
  const ago = (minutes: number) => nowMs - minutes * 60_000;

  // Attempt ids follow chronological order, as autoincrement ids do in D1.
  const simulationFinishedMs = ago(SIMULATION_STARTED_MINUTES_AGO) + SIMULATION_ELAPSED_SECONDS * 1000;
  const keyOf = (questionId: number) => DEMO_QUESTION_SEEDS.find((seed) => seed.id === questionId)!.answerKey;
  const raw = [
    ...ATTEMPT_SEEDS.map((seed) => ({ ...seed, simulationId: null as number | null, at: ago(seed.minutesAgo) })),
    ...DEMO_SIMULATION_ANSWERS.map((answer) => ({ questionId: answer.questionId, selected: answer.selected, confidence: answer.selected ? answer.confidence : "Branco", sessionType: "Simulado", simulationId: DEMO_SIMULATION_ID as number | null, at: simulationFinishedMs, minutesAgo: 0 })),
  ].sort((a, b) => a.at - b.at);
  const attempts: DemoAttempt[] = raw.map((entry, index) => {
    const { result, isCorrect } = classifyAttempt(entry.selected, keyOf(entry.questionId), entry.confidence);
    return { id: index + 1, questionId: entry.questionId, selectedOption: entry.selected, confidence: entry.confidence, result, isCorrect, sessionType: entry.sessionType, simulationId: entry.simulationId, answeredAt: sqlTimestamp(entry.at), answeredAtMs: entry.at };
  });

  const questions: Question[] = DEMO_QUESTION_SEEDS.map((seed) => {
    const discipline = byId(DEMO_DISCIPLINES, seed.disciplineId)!;
    const topic = byId(DEMO_TOPICS, seed.topicId)!;
    const subtopic = byId(DEMO_SUBTOPICS, seed.subtopicId)!;
    const baseText = byId(DEMO_BASE_TEXTS, seed.baseTextId);
    const catalog = (id: number) => byId(DEMO_CATALOG, id)!;
    const own = attempts.filter((attempt) => attempt.questionId === seed.id);
    const options: QuestionOption[] = seed.options.map(([label, content], position) => ({ id: seed.id * 10 + position, label, content, position }));
    return {
      id: seed.id,
      statement: seed.statement,
      baseTextId: baseText?.id ?? null,
      baseTextTitle: baseText?.title ?? null,
      baseTextContent: baseText?.content ?? null,
      disciplineId: discipline.id,
      disciplineName: discipline.name,
      topicId: topic.id,
      topicName: topic.name,
      subtopicId: subtopic.id,
      subtopic: subtopic.name,
      classificationMethod: seed.classificationReviewRequired ? "Automática" : "Confirmada manualmente",
      classificationConfidence: seed.classificationReviewRequired ? "Média" : "Alta",
      classificationReviewRequired: Boolean(seed.classificationReviewRequired),
      answerKey: seed.answerKey,
      comment: seed.comment,
      commentOrigin: "Elaborado pelo professor",
      commentReviewStatus: "Revisado",
      difficulty: catalog(seed.difficultyId).name,
      difficultyId: seed.difficultyId,
      board: catalog(seed.boardId).name,
      boardId: seed.boardId,
      organization: catalog(seed.organizationId).name,
      organizationId: seed.organizationId,
      contest: catalog(seed.contestId).name,
      contestId: seed.contestId,
      role: catalog(seed.roleId).name,
      roleId: seed.roleId,
      year: seed.year,
      originalNumber: seed.originalNumber,
      sourceType: "Manual",
      sourceName: "Original sample items (fictional exam metadata)",
      notes: seed.notes ?? null,
      status: seed.status ?? "Ativa",
      transcriptionCorrected: false,
      createdAt: sqlTimestamp(ago(seed.createdDaysAgo * DAY)),
      attemptCount: own.length,
      correctCount: own.filter((attempt) => attempt.isCorrect === 1).length,
      manualReview: DEMO_MANUAL_REVIEW_IDS.includes(seed.id),
      options,
      images: demoMediaFor("question", seed.id),
      baseTextImages: baseText ? demoMediaFor("baseText", baseText.id) : [],
      transcriptionAudits: [],
    };
  });

  const simulationAttempts = attempts.filter((attempt) => attempt.simulationId === DEMO_SIMULATION_ID);
  const simulationQuestions: DemoSimulationQuestion[] = DEMO_SIMULATION_ANSWERS.map((answer, index) => {
    const graded = simulationAttempts.find((attempt) => attempt.questionId === answer.questionId)!;
    return {
      simulationQuestionId: 500 + index + 1,
      position: index + 1,
      questionId: answer.questionId,
      selectedOption: answer.selected,
      confidence: answer.selected ? answer.confidence : "Branco",
      result: graded.result,
      isCorrect: graded.isCorrect,
      answeredAt: answer.selected ? sqlTimestamp(simulationFinishedMs - (DEMO_SIMULATION_ANSWERS.length - index) * 5 * 60_000) : null,
    };
  });
  // Same rule as finishing a real mock exam (worker/domain/api/simulations/[id]).
  const metrics = calculateMetrics(simulationQuestions.filter((item) => item.isCorrect !== null).map((item) => ({ isCorrect: item.isCorrect, confidence: item.confidence, result: item.result })));

  return {
    nowMs,
    questions,
    attempts,
    manualReviewIds: new Set(DEMO_MANUAL_REVIEW_IDS),
    simulation: {
      id: DEMO_SIMULATION_ID,
      title: DEMO_SIMULATION_TITLE,
      status: "Finalizado",
      timerMode: "Tempo limite",
      timeLimitSeconds: 60 * 60,
      startedAt: sqlTimestamp(ago(SIMULATION_STARTED_MINUTES_AGO)),
      finishedAt: sqlTimestamp(simulationFinishedMs),
      elapsedSeconds: SIMULATION_ELAPSED_SECONDS,
      currentPosition: DEMO_SIMULATION_ANSWERS.length,
      totalQuestions: DEMO_SIMULATION_ANSWERS.length,
      config: { mode: "automatic", disciplineIds: [1, 2, 3, 4], quantity: DEMO_SIMULATION_ANSWERS.length },
      metrics,
      questions: simulationQuestions,
    },
  };
}
