import type {AdsAssumptions} from "./ads-plan";
export function simulateAds(p:AdsAssumptions){return {clicks:{low:Math.floor(p.budget/p.cpcHigh),high:Math.floor(p.budget/p.cpcLow)},conversions:{low:Math.floor(p.budget/p.cpcHigh*p.cvrLow/100),high:Math.floor(p.budget/p.cpcLow*p.cvrHigh/100)}};}
