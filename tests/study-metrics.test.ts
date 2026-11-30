import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateMetrics,
  calculateReviewPriority,
  reviewStatus,
} from "../lib/study-metrics.ts";

test("calcula bruto e domínio com os pesos centralizados", () => {
  const metrics = calculateMetrics([
    { isCorrect: 1, confidence: "Seguro", result: "ACERTO" },
    { isCorrect: 1, confidence: "Dúvida", result: "ACERTO COM DÚVIDA" },
    { isCorrect: 1, confidence: "Chute", result: "ACERTO POR CHUTE" },
    { isCorrect: 0, confidence: "Seguro", result: "ERRO" },
    { isCorrect: 0, confidence: "Branco", result: "BRANCO" },
  ]);
  assert.equal(metrics.considered, 5);
  assert.equal(metrics.correct, 3);
  assert.equal(metrics.errors, 1);
  assert.equal(metrics.blanks, 1);
  assert.equal(metrics.safeCorrect, 1);
  assert.equal(metrics.doubtCorrect, 1);
  assert.equal(metrics.guessCorrect, 1);
  assert.equal(metrics.grossPercent, 60);
  assert.equal(metrics.masteryPercent, 37);
});

test("prioriza problemas persistentes e reduz após acertos seguros", () => {
  const repeatedErrors = calculateReviewPriority({
    errors: 5, doubts: 0, guesses: 0, daysSinceLastAttempt: 1,
    daysSinceLastSafeCorrect: null, attempts: 6, topicMasteryPercent: 30,
    manualMarked: false, secureStreak: 0, lastResult: "ERRO",
  });
  const mastered = calculateReviewPriority({
    errors: 1, doubts: 0, guesses: 0, daysSinceLastAttempt: 1,
    daysSinceLastSafeCorrect: 1, attempts: 3, topicMasteryPercent: 90,
    manualMarked: false, secureStreak: 2, lastResult: "ACERTO",
  });
  const guesses = calculateReviewPriority({
    errors: 0, doubts: 0, guesses: 3, daysSinceLastAttempt: 1,
    daysSinceLastSafeCorrect: null, attempts: 3, topicMasteryPercent: 30,
    manualMarked: false, secureStreak: 0, lastResult: "ACERTO POR CHUTE",
  });
  const stale = calculateReviewPriority({
    errors: 1, doubts: 0, guesses: 0, daysSinceLastAttempt: 40,
    daysSinceLastSafeCorrect: null, attempts: 1, topicMasteryPercent: 50,
    manualMarked: false, secureStreak: 0, lastResult: "ERRO",
  });

  assert.ok(repeatedErrors.score > stale.score);
  assert.ok(stale.score > guesses.score);
  assert.ok(guesses.score > mastered.score);
  assert.equal(repeatedErrors.level, "Alta");
  assert.equal(mastered.level, "Dominada");
});

test("evolução do caderno exige dois acertos seguros consecutivos", () => {
  assert.equal(reviewStatus(0), "Em revisão");
  assert.equal(reviewStatus(1), "Melhorando");
  assert.equal(reviewStatus(2), "Dominada");
});
