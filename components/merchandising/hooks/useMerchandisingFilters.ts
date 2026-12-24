import { sellingMargin } from '../../../utils/priceManager';
import { useState, useMemo, useEffect } from 'react';
import type { Product } from '../../../types';
import type { MerchandisingFilters } from '../MerchandisingContext';

interface UseMerchandisingFiltersProps {
    products: Product[];
}

export const useMerchandisingFilters = ({
    products
}: UseMerchandisingFiltersProps) => {
    const [searchTerm, setSearchTerm] = useState('');

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);

    // Advanced Filtering & Sorting State
    const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
    const [sortConfig, setSortConfig] = useState<{ key: keyof Product | 'margin'; direction: 'asc' | 'desc' }>({
        key: 'name',
        direction: 'asc'
    });
    const [filters, setFilters] = useState<MerchandisingFilters>({
        categories: [],
        sites: [],
        velocities: [],
        onSale: null,
        minPrice: '',
        maxPrice: '',
        minMargin: '',
        maxMargin: ''
    });

    // Sorting Helper
    const handleSort = (key: keyof Product | 'margin') => {
        if (sortConfig.key === key) {
            setSortConfig({ ...sortConfig, direction: sortConfig.direction === 'asc' ? 'desc' : 'asc' });
        } else {
            setSortConfig({ key, direction: 'asc' });
        }
    };

    // Filtering
    const filteredProducts = useMemo(() => {
        let result = products.filter(p =>
            p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            p.sku.toLowerCase().includes(searchTerm.toLowerCase())
        );

        // Category Filter
        if (filters.categories.length > 0) {
            result = result.filter(p => filters.categories.includes(p.category));
        }

        // Site Filter
        if (filters.sites.length > 0) {
            result = result.filter(p => filters.sites.includes(p.siteId || p.site_id || ''));
        }

        // Velocity Filter
        if (filters.velocities.length > 0) {
            result = result.filter(p => filters.velocities.includes(p.salesVelocity || ''));
        }

        // Sale Filter
        if (filters.onSale !== null) {
            result = result.filter(p => p.isOnSale === filters.onSale);
        }

        // Price Range Filter
        if (filters.minPrice !== '') {
            const minPrice = parseFloat(filters.minPrice);
            if (Number.isFinite(minPrice)) {
                result = result.filter(p => p.price >= minPrice);
            }
        }
        if (filters.maxPrice !== '') {
            const maxPrice = parseFloat(filters.maxPrice);
            if (Number.isFinite(maxPrice)) {
                result = result.filter(p => p.price <= maxPrice);
            }
        }

        // Margin Range Filter
        if (filters.minMargin !== '' || filters.maxMargin !== '') {
            const parsedMin = filters.minMargin !== '' ? parseFloat(filters.minMargin) : -Infinity;
            const parsedMax = filters.maxMargin !== '' ? parseFloat(filters.maxMargin) : Infinity;
            const min = Number.isFinite(parsedMin) ? parsedMin : -Infinity;
            const max = Number.isFinite(parsedMax) ? parsedMax : Infinity;
            result = result.filter(p => {
                const margin = sellingMargin(p);
                if (margin === null) return false;
                return margin >= min && margin <= max;
            });
        }

        // Sorting
        result.sort((a, b) => {
            let valA: unknown;
            let valB: unknown;

            if (sortConfig.key === 'margin') {
                valA = sellingMargin(a);
                valB = sellingMargin(b);
            } else {
                valA = a[sortConfig.key];
                valB = b[sortConfig.key];
            }

            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;

            const modifier = sortConfig.direction === 'asc' ? 1 : -1;
            if (typeof valA === 'string' && typeof valB === 'string') {
                return valA.localeCompare(valB) * modifier;
            }
            if (typeof valA === 'number' && typeof valB === 'number') {
                return (valA - valB) * modifier;
            }
            return String(valA).localeCompare(String(valB)) * modifier;
        });

        return result;
    }, [products, searchTerm, filters, sortConfig]);

    // Reset page when search or filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, filters]);

    return {
        searchTerm,
        setSearchTerm,
        currentPage,
        setCurrentPage,
        itemsPerPage,
        setItemsPerPage,
        isFilterPanelOpen,
        setIsFilterPanelOpen,
        sortConfig,
        setSortConfig,
        filters,
        setFilters,
        handleSort,
        filteredProducts
    };
};
