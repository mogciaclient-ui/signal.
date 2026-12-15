// Browser-safe shapes only: no server secrets or node:crypto imports.
export type SiteRule={mode:'page'|'manual';path:string};
export const blankSiteTracking=()=>({revision:0,origin:'',pixelId:'',pixelMode:'install' as 'install'|'existing',enabled:false,inquiry:{mode:'page' as SiteRule['mode'],path:''},application:{mode:'page' as SiteRule['mode'],path:''}});
