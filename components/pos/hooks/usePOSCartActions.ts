import React from 'react';
import { Product, CartItem, SaleEntryMethod, Site, User } from '../../../types';
import { needsQuantityPrompt, getSellUnit, normalizeQuantity } from '../../../utils/units';
import { useLanguage } from '../../../contexts/LanguageContext';

interface UsePOSCartActionsProps {
    cart: CartItem[];
    setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
    weightPromptProduct: Product | null;
    setWeightPromptProduct: React.Dispatch<React.SetStateAction<Product | null>>;
    miscItem: { name: string; price: string };
    setMiscItem: React.Dispatch<React.SetStateAction<{ name: string; price: string }>>;
    setIsMiscItemModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    activeSite: Site | undefined;
    addNotification: (type: 'alert' | 'success' | 'info', message: string, userId?: string, isGlobal?: boolean) => void;
    setCartDiscount: React.Dispatch<React.SetStateAction<number>>;
    setAppliedDiscountCode: React.Dispatch<React.SetStateAction<string | null>>;
    setAppliedDiscountCodeDetails: React.Dispatch<React.SetStateAction<any>>;
    setDiscountCodeInput: React.Dispatch<React.SetStateAction<string>>;
    setDiscountCodeError: React.Dispatch<React.SetStateAction<string>>;
    setIsRoundingEnabled: React.Dispatch<React.SetStateAction<boolean>>;
    user?: User | null;
}

export const usePOSCartActions = ({
    cart,
    setCart,
    weightPromptProduct,
    setWeightPromptProduct,
    miscItem,
    setMiscItem,
    setIsMiscItemModalOpen,
    activeSite,
    addNotification,
    setCartDiscount,
    setAppliedDiscountCode,
    setAppliedDiscountCodeDetails,
    setDiscountCodeInput,
    setDiscountCodeError,
    setIsRoundingEnabled,
    user
}: UsePOSCartActionsProps) => {

    const { t } = useLanguage();
    const pendingEntryMethodRef = React.useRef<SaleEntryMethod>('manual_lookup');

    const addToCart = React.useCallback((product: Product, entryMethod: SaleEntryMethod = 'manual_lookup') => {
        if ((product.stock ?? 0) <= 0) {
            addNotification('alert', t('pos.itemOutOfStock', { name: product.name }));
            return;
        }
        if (needsQuantityPrompt(product.unit)) {
            pendingEntryMethodRef.current = entryMethod;
            setWeightPromptProduct(product);
            return;
        }
        const effectivePrice = product.isOnSale && product.salePrice ? product.salePrice : product.price;
        setCart(prev => {
            const existing = prev.find(item => item.id === product.id);
            if (existing) {
                if (existing.quantity >= product.stock) {
                    addNotification('alert', t('pos.cannotAddMoreUnits', { count: product.stock }));
                    return prev;
                }
                const nextEntryMethod: SaleEntryMethod = existing.entryMethod === 'manual_lookup' || entryMethod === 'manual_lookup'
                    ? 'manual_lookup'
                    : 'scanned';
                return prev.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1, entryMethod: nextEntryMethod } : item);
            }
            return [...prev, { ...product, price: effectivePrice, quantity: 1, entryMethod }];
        });
    }, [addNotification, setWeightPromptProduct, setCart, t]);

    const confirmWeightEntry = React.useCallback((qty: number) => {
        if (!weightPromptProduct || qty <= 0) {
            setWeightPromptProduct(null);
            return;
        }
        const product = weightPromptProduct;
        const entryMethod = pendingEntryMethodRef.current;
        const unit = getSellUnit(product.unit);
        const normalizedQty = normalizeQuantity(qty, product.unit);
        const effectivePrice = product.isOnSale && product.salePrice ? product.salePrice : product.price;
        setCart(prev => {
            const existing = prev.find(item => item.id === product.id);
            if (existing) {
                const newQty = existing.quantity + normalizedQty;
                if (newQty > product.stock) {
                    addNotification('alert', t('pos.cannotAddMoreMeasured', { count: product.stock, unit: unit.shortLabel }));
                    return prev;
                }
                const nextEntryMethod: SaleEntryMethod = existing.entryMethod === 'manual_lookup' || entryMethod === 'manual_lookup'
                    ? 'manual_lookup'
                    : 'scanned';
                return prev.map(item => item.id === product.id ? { ...item, quantity: normalizeQuantity(newQty, product.unit), entryMethod: nextEntryMethod } : item);
            }
            return [...prev, { ...product, price: effectivePrice, quantity: normalizedQty, entryMethod }];
        });
        pendingEntryMethodRef.current = 'manual_lookup';
        setWeightPromptProduct(null);
    }, [weightPromptProduct, addNotification, setWeightPromptProduct, setCart, t]);

    const addMiscItem = React.useCallback(() => {
        const price = parseFloat(miscItem.price);
        if (!Number.isFinite(price) || price <= 0) return;
        const newItem: CartItem = {
            id: `MISC-${Date.now()}`,
            siteId: activeSite?.id || 'SITE-001',
            name: miscItem.name?.trim() || 'Miscellaneous',
            price,
            quantity: 1,
            category: 'General',
            stock: 9999,
            sku: 'MISC',
            isMisc: true,
            entryMethod: 'manual_lookup',
            image: 'https://ui-avatars.com/api/?name=Misc+Item&background=random&color=fff',
            status: 'active'
        };
        setCart(prev => [...prev, newItem]);
        setIsMiscItemModalOpen(false);
        setMiscItem({ name: 'Misc Item', price: '' });
    }, [miscItem, activeSite, setCart, setIsMiscItemModalOpen, setMiscItem]);

    const updateQuantity = React.useCallback((id: string, delta: number) => {
        setCart(prev => prev.map(item => {
            if (item.id === id) {
                const unit = getSellUnit(item.unit);
                const step = unit.allowDecimal ? 0.1 : 1;
                const actualDelta = delta > 0 ? step : -step;
                const newQty = normalizeQuantity(item.quantity + actualDelta, item.unit);
                if (actualDelta > 0 && newQty > item.stock) {
                    addNotification('alert', t('pos.stockLimitReached', { count: item.stock, unit: unit.shortLabel || 'units' }));
                    return item;
                }
                return newQty > 0 ? { ...item, quantity: newQty } : item;
            }
            return item;
        }));
    }, [addNotification, setCart, t]);

    const setCartItemQuantity = React.useCallback((id: string, qty: number) => {
        setCart(prev => prev.map(item => {
            if (item.id === id) {
                const unit = getSellUnit(item.unit);
                const normalized = normalizeQuantity(qty, item.unit);
                if (normalized > item.stock) {
                    addNotification('alert', t('pos.stockLimitReached', { count: item.stock, unit: unit.shortLabel || 'units' }));
                    return item;
                }
                return normalized > 0 ? { ...item, quantity: normalized } : item;
            }
            return item;
        }));
    }, [addNotification, setCart, t]);

    const updateCartItemPrice = React.useCallback((id: string, price: number) => {
        setCart(prev => prev.map(item => item.id === id ? { ...item, price } : item));
    }, [setCart]);

    const removeFromCart = React.useCallback((id: string) => {
        setCart(prev => prev.filter(item => item.id !== id));
    }, [setCart]);

    const clearCart = React.useCallback(() => {
        if (cart.length > 0) {
            const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
            const itemsList = cart.map(i => `${i.quantity}x ${i.name}`).join(', ');
            
            // Background audit log for Loss Prevention tracking
            (async () => {
                try {
                    const { systemLogsService } = await import('../../../services/supabase.service');
                    await systemLogsService.create({
                        module: 'POS_VOID_AUDIT',
                        action: 'CART_CLEARED_OR_VOIDED',
                        user_name: user?.name || 'Cashier',
                        details: `Cart containing ${cart.length} item types (${itemsList}) worth ETB ${cartTotal.toLocaleString()} was cleared/voided.`
                    });
                } catch {
                    // Non-blocking log
                }
            })();
        }

        setCart([]);
        setCartDiscount(0);
        setAppliedDiscountCode(null);
        setAppliedDiscountCodeDetails(null);
        setDiscountCodeInput('');
        setDiscountCodeError('');
        setIsRoundingEnabled(true);
    }, [cart, setCart, setCartDiscount, setAppliedDiscountCode, setAppliedDiscountCodeDetails, setDiscountCodeInput, setDiscountCodeError, setIsRoundingEnabled]);

    return {
        addToCart,
        confirmWeightEntry,
        addMiscItem,
        updateQuantity,
        setCartItemQuantity,
        updateCartItemPrice,
        removeFromCart,
        clearCart
    };
};
