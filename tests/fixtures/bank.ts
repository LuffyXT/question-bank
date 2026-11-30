import type {Question} from '../../lib/types';
import {solverCatalog,solverQuestion,longSolverQuestion} from './solver.ts';
export const bankCatalog=solverCatalog;
export const bankQuestion:Question={...solverQuestion,attemptCount:7,sourceName:'Fonte local',manualReview:false};
export const longBankQuestion:Question={...longSolverQuestion,attemptCount:125,sourceName:'Fonte local extensa',manualReview:true,comment:(solverQuestion.comment+'\n').repeat(20)};
export const bankQuestions=(count=52)=>Array.from({length:count},(_,i)=>({...bankQuestion,id:401+i,statement:i===0?bankQuestion.statement:`Questão local ${i+1}: ${bankQuestion.statement}`,status:['Ativa','Anulada','Desatualizada','Sem gabarito','Em revisão'][i%5],sourceType:i%3===0?'Oficial':i%3===1?'Material externo':'Gerada por IA',attemptCount:i}));
