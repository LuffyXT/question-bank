import {solverCatalog,solverQuestion,longSolverQuestion} from './solver.ts';
import type {MetaCatalog,Question} from '../../lib/types';
const managed=(id:number,kind:string,name:string)=>({id,kind,name,normalizedName:name,active:true,sortOrder:0,relatedCount:1});
export const formCatalog:MetaCatalog={...solverCatalog,roles:[managed(9,'role','Técnico administrativo')],difficulties:[managed(10,'difficulty','Média'),managed(13,'difficulty','Difícil')]};
export const formQuestion:Question={...solverQuestion,boardId:3,organizationId:5,contestId:7,roleId:9,difficultyId:10,commentOrigin:'Material original',sourceName:'Edital local',notes:'Observação literal',options:solverQuestion.options!.map((o,i)=>({...o,id:501+i}))};
export const longFormQuestion:Question={...formQuestion,statement:longSolverQuestion.statement,baseTextContent:longSolverQuestion.baseTextContent,options:longSolverQuestion.options};

export const longFormCatalog:MetaCatalog={...formCatalog,disciplines:formCatalog.disciplines.map(d=>d.id===1?{...d,name:'Língua Portuguesa aplicada à interpretação de textos normativos e administrativos municipais'}:d),boards:formCatalog.boards.map(b=>b.id===3?{...b,name:'Comissão Municipal de Organização e Acompanhamento do Concurso Público da Região Administrativa de Demonstração'}:b),topics:formCatalog.topics.map(t=>t.id===11?{...t,name:'Concordância verbal de sujeitos compostos em textos normativos e administrativos extensos'}:t)};
