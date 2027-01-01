'use strict';
// Evaluation only. Stored spend, marketplace caps, CPC and finance postings remain nominal.
function breakdown(spend){
 if(!Number.isSafeInteger(spend)||spend<0)return {tax:null,admin:null,totalCost:null};
 const tax=Math.round(spend*11/100),admin=Math.round(spend/100);
 return {tax,admin,totalCost:spend+tax+admin};
}
function evaluationRows(rows){
 return rows.map(row=>({...row,rawSpend:row.spend,spend:row.totalCost}));
}
const usage=row=>row.rawSpend??row.spend;
module.exports={breakdown,evaluationRows,usage};
