import type {ReactNode} from 'react';
export default function PageHeading({label,title,subtitle,actions,className='',extra}:{label:string;title:string;subtitle:string;actions?:ReactNode;className?:string;extra?:ReactNode}){
 return <header className={`page-header ${className}`}><div><div className="overline">{label}</div><h1><b className="page-title-name">{title}<span className="page-title-dot" aria-hidden="true">.</span></b><span>{subtitle}</span></h1>{extra}</div><div className="page-header-actions">{actions}</div></header>;
}
