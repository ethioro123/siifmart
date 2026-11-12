import { useState } from 'react';
import { expensesService } from '../services/expenses.service';
import { logger } from '../utils/logger';
import type { ExpenseRecord } from '../types';

interface UseExpenseActionsParams {
   user: any;
   activeSiteId?: string;
   activeCountry: string;
   effectiveCountry?: string;
   thresholdLimit?: number;
   localExpenses: ExpenseRecord[];
   setLocalExpenses: React.Dispatch<React.SetStateAction<ExpenseRecord[]>>;
   newExpData: Partial<ExpenseRecord>;
   setNewExpData: React.Dispatch<React.SetStateAction<Partial<ExpenseRecord>>>;
   setIsAddExpenseOpen: (open: boolean) => void;
   setIsSubmitting: (sub: boolean) => void;
   addNotification: (type: any, message: string) => void;
}

export function useExpenseActions({
   user,
   activeSiteId,
   activeCountry,
   effectiveCountry,
   thresholdLimit,
   localExpenses,
   setLocalExpenses,
   newExpData,
   setNewExpData,
   setIsAddExpenseOpen,
   setIsSubmitting,
   addNotification
}: UseExpenseActionsParams) {
   const [isVoidExpenseModalOpen, setIsVoidExpenseModalOpen] = useState(false);
   const [expenseToVoid, setExpenseToVoid] = useState<ExpenseRecord | null>(null);
   const [isRejectExpenseModalOpen, setIsRejectExpenseModalOpen] = useState(false);
   const [expenseToReject, setExpenseToReject] = useState<ExpenseRecord | null>(null);
   const [isSettleExpenseModalOpen, setIsSettleExpenseModalOpen] = useState(false);
   const [expenseToSettle, setExpenseToSettle] = useState<ExpenseRecord | null>(null);

   const findExpenseRecord = (exp: ExpenseRecord | string) =>
      typeof exp === 'string'
         ? localExpenses.find(e => e.id === exp) || ({ id: exp, amount: 0, category: 'Other', description: '' } as ExpenseRecord)
         : exp;

   const handleAddExpense = async () => {
      if (!newExpData.description || !newExpData.amount) return;
      setIsSubmitting(true);
      try {
         const expensePayload: any = {
            siteId: activeSiteId || 'SITE-0001',
            countryCode: activeCountry,
            date: newExpData.date || new Date().toISOString().split('T')[0],
            category: (newExpData.category as any) || 'Other',
            description: newExpData.description,
            amount: Number(newExpData.amount),
            status: 'Pending',
            createdById: user?.id || user?.employeeId,
            createdByName: user?.name || 'Staff Member',
            creatorUser: {
               id: user?.id || user?.employeeId || 'STAFF-001',
               name: user?.name || 'Staff Member',
               role: user?.role || 'staff'
            },
            thresholdLimit: thresholdLimit || 50000
         };
         const saved = await expensesService.create(expensePayload);
         setLocalExpenses(prev => [saved, ...prev]);
         setIsAddExpenseOpen(false);
         setNewExpData({ category: 'Other', status: 'Pending', date: new Date().toISOString().split('T')[0] });
         addNotification('success', `Expense submitted (${saved.escalatedToCeo ? 'Escalated to CEO' : 'Pending Approval'}).`);
      } catch (error: any) {
         logger.error('useExpenseActions', 'Failed to create expense', error as Error);
         addNotification('alert', error?.message || 'Failed to log expense');
      } finally {
         setIsSubmitting(false);
      }
   };

   const handleApproveExpense = async (id: string) => {
      setIsSubmitting(true);
      try {
         const approverUser = {
            id: user?.id || user?.employeeId || 'FIN-MGR-001',
            name: user?.name || 'Country Finance Director',
            role: user?.role || 'country_finance_director',
            countryCode: user?.country_code || (user as any)?.countryCode || (user as any)?.country || effectiveCountry || 'ET'
         };
         const updated = await expensesService.approve(id, approverUser);
         setLocalExpenses(prev => prev.map(e => e.id === id ? updated : e));
         addNotification('success', `Expense approved by ${approverUser.name}`);
      } catch (error: any) {
         logger.error('useExpenseActions', 'Failed to approve expense', error as Error);
         addNotification('alert', error?.message || 'Failed to approve expense');
      } finally {
         setIsSubmitting(false);
      }
   };

   const executeReject = async (id: string, reason: string) => {
      setIsSubmitting(true);
      try {
         const rejectorUser = {
            id: user?.id || user?.employeeId || 'FIN-MGR-001',
            name: user?.name || 'Country Finance Director',
            role: user?.role || 'country_finance_director',
            reason
         };
         const updated = await expensesService.reject(id, rejectorUser);
         setLocalExpenses(prev => prev.map(e => e.id === id ? updated : e));
         setIsRejectExpenseModalOpen(false);
         setExpenseToReject(null);
         addNotification('info', `Expense marked as rejected by ${rejectorUser.name}`);
      } catch (error: any) {
         logger.error('useExpenseActions', 'Failed to reject expense', error as Error);
         addNotification('alert', error?.message || 'Failed to reject expense');
      } finally {
         setIsSubmitting(false);
      }
   };

   const handleTriggerRejectExpense = (exp: ExpenseRecord | string) => {
      setExpenseToReject(findExpenseRecord(exp));
      setIsRejectExpenseModalOpen(true);
   };

   const handleRejectExpense = async (id: string, reason?: string) => {
      if (!reason?.trim()) {
         handleTriggerRejectExpense(id);
         return;
      }
      await executeReject(id, reason.trim());
   };

   const handleConfirmRejectExpense = async (reason: string) => {
      if (!expenseToReject) return;
      await executeReject(expenseToReject.id, reason);
   };

   const handleTriggerSettleExpense = (exp: ExpenseRecord | string) => {
      setExpenseToSettle(findExpenseRecord(exp));
      setIsSettleExpenseModalOpen(true);
   };

   const handleConfirmSettleExpense = async (paymentRef: string) => {
      if (!expenseToSettle) return;
      setIsSubmitting(true);
      try {
         const settled = await expensesService.recordPayment(expenseToSettle.id, {
            paymentRef,
            paidById: user?.id || user?.employeeId || 'FIN-MGR-001',
            paidByName: user?.name || 'Country Finance Director'
         });
         setLocalExpenses(prev => prev.map(e => e.id === expenseToSettle.id ? settled : e));
         setIsSettleExpenseModalOpen(false);
         setExpenseToSettle(null);
         addNotification('success', `Expense #${expenseToSettle.id.slice(0, 8)} settled (${paymentRef}).`);
      } catch (error: any) {
         logger.error('useExpenseActions', 'Failed to settle expense', error as Error);
         addNotification('alert', error?.message || 'Failed to settle expense');
      } finally {
         setIsSubmitting(false);
      }
   };

   const handleTriggerVoidExpense = (exp: ExpenseRecord | string) => {
      setExpenseToVoid(findExpenseRecord(exp));
      setIsVoidExpenseModalOpen(true);
   };

   const handleConfirmVoidExpense = async (reason: string) => {
      if (!expenseToVoid) return;
      setIsSubmitting(true);
      try {
         const voided = await expensesService.voidExpense(expenseToVoid.id, {
            reason,
            voidedById: user?.id || user?.employeeId || 'FIN-MGR-001',
            voidedByName: user?.name || 'Country Finance Director'
         });
         setLocalExpenses(prev => prev.map(e => e.id === expenseToVoid.id ? voided : e));
         setIsVoidExpenseModalOpen(false);
         setExpenseToVoid(null);
         addNotification('success', `Expense #${expenseToVoid.id.slice(0, 8)} voided successfully.`);
      } catch (error: any) {
         logger.error('useExpenseActions', 'Failed to void expense', error as Error);
         addNotification('alert', error?.message || 'Failed to void expense');
      } finally {
         setIsSubmitting(false);
      }
   };

   return {
      isVoidExpenseModalOpen,
      setIsVoidExpenseModalOpen,
      expenseToVoid,
      setExpenseToVoid,
      isRejectExpenseModalOpen,
      setIsRejectExpenseModalOpen,
      expenseToReject,
      setExpenseToReject,
      isSettleExpenseModalOpen,
      setIsSettleExpenseModalOpen,
      expenseToSettle,
      setExpenseToSettle,
      handleAddExpense,
      handleApproveExpense,
      handleRejectExpense,
      handleTriggerRejectExpense,
      handleConfirmRejectExpense,
      handleTriggerSettleExpense,
      handleConfirmSettleExpense,
      handleTriggerVoidExpense,
      handleConfirmVoidExpense
   };
}
