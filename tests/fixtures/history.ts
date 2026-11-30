import type { Discipline } from "../../lib/types";

// Exact GET /attempts projection: isCorrect is a SQLite integer/null, not a new metric.
export type HistoryRow = {
  id:number;questionId:number;selectedOption:string|null;confidence:string;result:string;
  isCorrect:number|null;sessionType:string;simulationId:number|null;answeredAt:string;
  statement:string;disciplineName:string;topicName:string|null;
};
export const historyDisciplines:Discipline[]=[
  {id:1,name:"Língua Portuguesa",slug:"lingua-portuguesa"},
  {id:2,name:"Direito Administrativo",slug:"direito-administrativo"},
];
export const historyRows:HistoryRow[]=[
  {id:601,questionId:41,selectedOption:"A",confidence:"Seguro",result:"ACERTO",isCorrect:1,sessionType:"Estudo",simulationId:null,answeredAt:"2026-10-16 12:30:00",statement:"Assinale a alternativa que preserva a concordância verbal no trecho apresentado.",disciplineName:"Língua Portuguesa",topicName:"Concordância"},
  {id:600,questionId:52,selectedOption:"B",confidence:"Dúvida",result:"ERRO",isCorrect:0,sessionType:"Simulado",simulationId:18,answeredAt:"2026-10-16T02:15:00Z",statement:"Considere os princípios que orientam a atuação da Administração Pública e identifique a situação descrita.",disciplineName:"Direito Administrativo",topicName:"Princípios administrativos"},
  {id:599,questionId:41,selectedOption:null,confidence:"Branco",result:"BRANCO",isCorrect:0,sessionType:"Caderno",simulationId:null,answeredAt:"2026-10-14 22:00:00",statement:"Assinale a alternativa que preserva a concordância verbal no trecho apresentado.",disciplineName:"Língua Portuguesa",topicName:null},
];
export function manyHistoryRows(count=205):HistoryRow[]{return Array.from({length:count},(_,i)=>({...historyRows[i%3],id:10000-i,questionId:5000-i,answeredAt:"2026-10-16 12:30:00"}));}
export const historyLongDiscipline="Direito Administrativo aplicado à fiscalização, ao controle externo e à responsabilidade dos agentes públicos";
export const worstHistoryDisciplines:Discipline[]=[{...historyDisciplines[0],name:historyLongDiscipline},historyDisciplines[1]];
export function worstHistoryRows():HistoryRow[]{
  const literal="  Considere a expressão f(x) = x² − 2x + 1 e o dispositivo a seguir.\n\n§ 1º — A Administração deverá observar os princípios constitucionais.\n<b>Texto literal, sem interpretação HTML</b> e **Markdown literal**.\n\nhttps://example.com/legislacao/administracao-publica/responsabilidade-dos-agentes-e-procedimentos-de-controle-externo\n";
  return ["ACERTO COM DÚVIDA","ACERTO POR CHUTE","SEM GABARITO","ACERTO SEGURO","ACERTO","ERRO","BRANCO"].map((result,i)=>({
    ...historyRows[i%3],id:9900-i,questionId:8000-i,result,answeredAt:"2026-10-16 12:30:00",sessionType:i===3?"Revisão recomendada":historyRows[i%3].sessionType,
    statement:i===0?literal.repeat(5):i===1?"Questão com vocabulário técnico: inconstitucionalissimamente.\n\nObserve acentos, pontuação, espaços e a referência ao art. 37 da Constituição Federal.":historyRows[i%3].statement,
    disciplineName:i===0?historyLongDiscipline:historyRows[i%3].disciplineName,
    topicName:i===0?"Controle da Administração Pública, responsabilização e fiscalização dos contratos administrativos":i===2?null:historyRows[i%3].topicName,
    selectedOption:i===2||result==="BRANCO"?null:i===1?"E":"A",confidence:i===2||result==="BRANCO"?"Branco":i===1?"Chute":result==="ACERTO"||result==="ACERTO SEGURO"?"Seguro":"Dúvida",isCorrect:i===2?null:result==="ERRO"||result==="BRANCO"?0:1,
  }));
}
