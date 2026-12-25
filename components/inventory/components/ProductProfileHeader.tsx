import {effectivePrice} from '../../../utils/pricingGovernance';
import {productSaleIssues} from '../../../utils/productDetailLogic';
import {formatLocationIdentity} from '../../../utils/locationIdentity';
import React from 'react';
import {Package} from 'lucide-react';
import type {Product} from '../../../types';
import {getCountryProfile} from '../../../utils/localization';
import {formatPriceValue} from '../../../utils/formatting';
import {formatStockDisplay,getSellUnit} from '../../../utils/units';
import {formatProductDisplayName} from '../../procurement/utils';
interface Props {product:Product;showCostPrice:boolean;currencySymbol?:string}
export function ProductProfileHeader({product,currencySymbol=getCountryProfile('ET').currencySymbol}:Props){
 const price=effectivePrice(product)||0;
 const stock=product.stock||0;
 const status=stock<=0?'Out of stock':product.minStock&&stock<=product.minStock?'Low stock':'In stock';
 const issues=productSaleIssues(product);
 return <section aria-label="Product overview" className="space-y-4 py-1 text-[var(--theme-text-primary)]">
  <div className="flex items-start gap-4">
   <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--theme-bg-subtle)]">
    {product.image&&!product.image.includes('placeholder.com')?<img src={product.image} alt="" className="h-full w-full object-cover"/>:<Package size={26} className="text-[var(--theme-text-muted)]"/>}
   </div>
   <div className="min-w-0 flex-1">
    <p className="text-sm text-[var(--theme-text-secondary)]">{product.category}</p>
    <h2 className="mt-1 text-2xl font-semibold leading-snug tracking-tight break-words">{formatProductDisplayName(product)||product.name}</h2>
    <p className="mt-2 text-sm text-[var(--theme-text-secondary)]"><span className="font-mono">{product.sku}</span><span className="mx-2" aria-hidden="true">·</span>{status}</p>
   </div>
  </div>
  <dl className="grid grid-cols-2 gap-4 border-y border-[var(--theme-border)] py-3">
   <div><dt className="text-sm text-[var(--theme-text-secondary)]">Selling price</dt><dd className="mt-1 text-2xl font-medium tabular-nums">{price>0?`${currencySymbol} ${formatPriceValue(price)}`:'Not set'}</dd><p className="mt-1 text-sm text-[var(--theme-text-secondary)]">per {getSellUnit(product.unit).shortLabel||'unit'}</p></div>
   <div><dt className="text-sm text-[var(--theme-text-secondary)]">On-hand stock</dt><dd className="mt-1 text-2xl font-medium tabular-nums">{formatStockDisplay(stock,product)}</dd><p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{formatLocationIdentity(product.location,'Location not assigned')}</p></div>
  </dl>
  {issues.length>0&&<div className="rounded-lg bg-[var(--theme-bg-subtle)] px-4 py-3 text-sm"><p className="font-medium">Sale readiness</p><ul className="mt-1 space-y-1">{issues.map(issue=><li key={issue}>{issue}</li>)}</ul></div>}

 </section>;
}
