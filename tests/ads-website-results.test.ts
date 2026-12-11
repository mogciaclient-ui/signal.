import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteResults,websiteSummary,adNumber} from '../lib/ads-website-results';
test('outbound website clicks never use all-clicks or inline/link-click actions as substitutes',()=>{
 assert.deepEqual(websiteResults({actions:[{action_type:'link_click',value:'999'}]}),{outboundClicks:null,landingPageViews:null,events:[]});
 const r=websiteResults({outbound_clicks:[{action_type:'outbound_click',value:'12'}],actions:[{action_type:'landing_page_view',value:'8'},{action_type:'offsite_conversion.fb_pixel_lead',value:'2'},{action_type:'lead',value:'5'},{action_type:'onsite_conversion.lead_grouped',value:'3'},{action_type:'offsite_conversion.fb_pixel_custom',value:'2'}]});
 assert.equal(r.outboundClicks,12);assert.equal(r.landingPageViews,8);assert.deepEqual(r.events,[{action_type:'offsite_conversion.fb_pixel_lead',value:'2'}]);
});
test('explicit zero is distinguishable from absent, invalid and unmeasured fields',()=>{
 assert.equal(websiteResults({actions:[]}).landingPageViews,null);
 assert.equal(websiteResults({actions:[{action_type:'landing_page_view',value:'0'}]}).landingPageViews,0);
 for(const v of [null,undefined,'',true,-1,'Infinity','NaN',{},[]])assert.equal(adNumber(v),null);
});
test('website outcome mappings do not sum overlapping lead/contact or attribution windows',()=>{
 const website=websiteResults({actions:[{action_type:'offsite_conversion.fb_pixel_lead',value:'5','1d_click':'2','7d_click':'5'},{action_type:'offsite_conversion.fb_pixel_contact',value:'3'},{action_type:'offsite_conversion.custom.123',value:'2'}]});
 const totals=websiteSummary([{website},{}],'offsite_conversion.fb_pixel_lead','offsite_conversion.custom.123');
 assert.deepEqual(totals.inquiries,{value:5,known:1,total:2});assert.equal(totals.applications.value,2);assert.equal(websiteSummary([{website}],'','').inquiries.value,null);
 assert.deepEqual(websiteSummary([],'','').outboundClicks,{value:null,known:0,total:0});
});

test('duplicate action breakdowns are unavailable rather than silently added or picked',()=>{assert.equal(websiteResults({actions:[{action_type:'landing_page_view',value:'4'},{action_type:'landing_page_view',value:'7'}]}).landingPageViews,null)});
