import type { SimulationDetail, SimulationSummary } from '../../lib/types';
import { solverQuestion, longSolverQuestion } from './solver.ts';
export const simulationFixture: SimulationDetail = {
  id: 71, title: 'Simulado local de revisão', status: 'Em andamento', timerMode: 'Tempo limite', timeLimitSeconds: 3600,
  startedAt: '2026-10-16T10:00:00Z', finishedAt: null, elapsedSeconds: 0, currentPosition: 0, totalQuestions: 2,
  correctCount: 0, errorCount: 0, blankCount: 0, safeCorrectCount: 0, doubtCorrectCount: 0, guessCorrectCount: 0,
  grossPercent: 0, masteryPercent: 0, config: {},
  questions: [solverQuestion, { ...solverQuestion, id: 402 }].map((q, i) => ({ ...q, simulationQuestionId: 801+i, position: i, selectedOption: null, confidence: 'Branco', answeredAt: null, answerKey: null, comment: null, result: null, isCorrect: null })),
};
export const finalSimulation: SimulationDetail = { ...simulationFixture, status: 'Finalizado', elapsedSeconds: 125,
  correctCount: 1, errorCount: 0, blankCount: 1, safeCorrectCount: 0, doubtCorrectCount: 1, guessCorrectCount: 0,
  grossPercent: 50, masteryPercent: 37.125, finishedAt: '2026-10-16T10:02:05Z',
  questions: simulationFixture.questions.map((q,i) => ({ ...q, answerKey: 'B', comment: solverQuestion.comment, selectedOption: i===0?'B':null, confidence: i===0?'Dúvida':'Branco', result: i===0?'ACERTO COM DÚVIDA':'BRANCO', isCorrect: i===0, answeredAt: i===0?'2026-10-16T10:01:00Z':null })),
};
export const longSimulation: SimulationDetail = { ...simulationFixture, title: ('Revisão de legislação e interpretação textual — ').repeat(5), questions: simulationFixture.questions.map(q=>({...q,...longSolverQuestion,simulationQuestionId:q.simulationQuestionId,position:q.position,answerKey:null,comment:null})) };
export const historyFixtures: SimulationSummary[] = Array.from({length: 23}, (_, i) => ({ ...i%2===0?finalSimulation:simulationFixture, id: 71+i, title: i===0?longSimulation.title:`Simulado local ${i+1}` }));
