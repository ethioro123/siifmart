import { useState, useEffect, useRef } from 'react';
import { Employee, Site, UserRole } from '../types';
import { autoSelectSiteForRole, getRecommendedDepartment, validateRoleSiteAssignment, getRoleLocationDescription, canRoleBeAtSiteType, validateRegionalBoundary, isCorporateHqDirectorateRole, isRegionalAdminFacilitySite, resolveEmployeeScopeLevel } from '../utils/roleSegregation';
import { SYSTEM_ROLES, getJobTitleForRole, getRoleHierarchy } from '../utils/roles';
import { canEmployRole } from '../utils/roleHiring';
import { logger } from '../utils/logger';
import { employeesService } from '../services/employees.service';
import { normalizeCountryCode, generateEmployeeEmail } from '../utils/employeeIdGenerator';
import { getSiteCountryId } from '../utils/siteIdGenerator';
import { isDirectOnboardingAuthorized, persistCandidateDocuments } from '../utils/employeeOnboardingGovernance';
import { useEmployeeDrafts } from './useEmployeeDrafts';
import { systemLogsService } from '../services/system-logs.service';
import { headcountQuotaService, QuotaEvaluationResult } from '../services/headcountQuota.service';

export interface NewEmployeeFormData {
   firstName: string;
   lastName: string;
   email: string;
   phone: string;
   password: string;
   createAppAccount: boolean;
   role: UserRole;
   jobTitle: string;
   department: string;
   salary: string;
   specialization: string;
   address: string;
   emergencyContact: string;
   joinDate: string;
   avatar: string;
   siteId?: string;
   reportsToEmployeeId?: string;
   functionalManagerEmployeeId?: string;
   nationalIdNumber?: string;
   nationalIdPhoto?: string | null;
   nationalIdInfo?: any;
   resume?: any;
   certificates?: any[];
}

interface UseEmployeeWizardProps {
   user?: { id?: string; role?: UserRole; name?: string; email?: string; siteId?: string } | null;
   employees: Employee[];
   sites: Site[];
   activeSite: Site | null | undefined;
   addEmployee: (emp: Employee, user?: string) => Promise<Employee | undefined | void> | void;
   addNotification: (type: 'success' | 'alert' | 'info', message: string) => void;
}

const DEPARTMENTS = ['Retail Operations', 'Logistics & Warehouse', 'Finance', 'Management', 'Human Resources', 'Security', 'Transport', 'Procurement', 'Merchandising'];

export function useEmployeeWizard({
   user,
   employees,
   sites: countrySites,
   activeSite,
   addEmployee,
   addNotification
}: UseEmployeeWizardProps) {
   const isStoreHiringManager = user?.role === 'store_manager' || user?.role === 'assistant_store_manager';
   const sites = isStoreHiringManager
      ? countrySites.filter(site => site.id === user?.siteId && site.type === 'Store' && site.status === 'Active')
      : countrySites;
   const defaultSite = isStoreHiringManager ? sites[0] : activeSite;
   const [addStep, setAddStep] = useState(1);
   const [isSubmitting, setIsSubmitting] = useState(false);
   const isSubmittingRef = useRef(false);
   const [isAddModalOpen, setIsAddModalOpen] = useState(false);
   const [quotaResult, setQuotaResult] = useState<QuotaEvaluationResult | null>(null);
   
   const [newEmpData, setNewEmpData] = useState<NewEmployeeFormData>({
      firstName: '', lastName: '', email: '', phone: '', password: '',
      createAppAccount: true,
      role: 'cashier' as UserRole,
      jobTitle: getJobTitleForRole('cashier'),
      department: 'Retail Operations',
      salary: '', specialization: '', address: '',
      emergencyContact: '', joinDate: new Date().toISOString().split('T')[0],
      avatar: '',
      siteId: defaultSite?.id,
      nationalIdNumber: '',
      nationalIdPhoto: null,
      nationalIdInfo: null,
      resume: null,
      certificates: []
   });

   // Automatically evaluate facility headcount quota when role, site or salary changes
   useEffect(() => {
      const siteId = newEmpData.siteId || activeSite?.id;
      if (siteId && newEmpData.role && (!isStoreHiringManager || siteId === defaultSite?.id)) {
         const proposedSalary = parseFloat(newEmpData.salary) || undefined;
         headcountQuotaService.evaluateFrontlineOnboarding(siteId, newEmpData.role, proposedSalary)
            .then(res => setQuotaResult(res))
            .catch(() => setQuotaResult(null));
      } else {
         setQuotaResult(null);
      }
   }, [newEmpData.siteId, newEmpData.role, newEmpData.salary, activeSite?.id, defaultSite?.id, isStoreHiringManager]);

   const getCreatableRoles = (): UserRole[] => {
      if (!user?.role) return [];
      return SYSTEM_ROLES.map(r => r.id).filter(roleId => canEmployRole(user.role, roleId));
   };

   const getAvailableDepartments = () => {
      if (!user?.role) return [];
      if (isCorporateHqDirectorateRole(user.role) || ['hr_generalist', 'talent_recruiter', 'regional_operations_manager', 'regional_hr_manager'].includes(user.role)) return DEPARTMENTS;
      const deptMap: Record<string, string[]> = {
         regional_procurement_manager: ['Procurement', 'Logistics & Warehouse'],
         regional_finance_manager: ['Finance', 'Management'],
         regional_merchandising_manager: ['Merchandising', 'Retail Operations'],
         regional_logistics_manager: ['Transport', 'Logistics & Warehouse'],
         store_manager: ['Retail Operations', 'Logistics & Warehouse', 'Transport'],
         assistant_store_manager: ['Retail Operations', 'Logistics & Warehouse'],
         regional_supply_chain_manager: ['Logistics & Warehouse', 'Transport', 'Procurement', 'Management'],
         warehouse_manager: ['Transport', 'Logistics & Warehouse'],
         dispatch_supervisor: ['Transport', 'Logistics & Warehouse'],
         inventory_manager: ['Logistics & Warehouse', 'Management'],
         regional_security_manager: ['Security'],
         regional_it_manager: ['Management', 'Retail Operations', 'Logistics & Warehouse'],
         regional_compliance_manager: ['Finance', 'Security', 'Management'],
         vendor_relations_manager: ['Procurement', 'Logistics & Warehouse'],
         cs_manager: ['Retail Operations', 'Management'],
      };
      return deptMap[user.role] || [];
   };

   const availableRoles = SYSTEM_ROLES.filter(r => getCreatableRoles().includes(r.id));
   const availableDepartments = getAvailableDepartments();
   const resetWizard = () => { setIsAddModalOpen(false); setAddStep(1); };

   const openBlankWizard = () => {
      const validRoles = getCreatableRoles();
      const validDepts = getAvailableDepartments();
      const initialRole = validRoles.length > 0 ? validRoles[0] : 'cashier';
      let initialSiteId = '';
      const activeIsValid = activeSite?.id && sites.some(s => s.id === activeSite.id) &&
         canRoleBeAtSiteType(initialRole, activeSite.type) &&
         (!isCorporateHqDirectorateRole(initialRole) || String(activeSite.code || '').toUpperCase().endsWith('-HQ'));
      if (isStoreHiringManager) {
         initialSiteId = defaultSite?.id || '';
      } else if (activeIsValid && activeSite?.id) {
         initialSiteId = activeSite.id;
      } else {
         initialSiteId = autoSelectSiteForRole(initialRole, sites) || activeSite?.id || (sites[0]?.id ?? '');
      }

      setNewEmpData({
         firstName: '', lastName: '', email: '', phone: '', password: '',
         createAppAccount: true,
         role: initialRole,
         jobTitle: getJobTitleForRole(initialRole),
         department: getRecommendedDepartment(initialRole) || (validDepts.length > 0 ? validDepts[0] : 'Retail Operations'),
         salary: '', specialization: '', address: '',
         emergencyContact: '', joinDate: new Date().toISOString().split('T')[0],
         avatar: '',
         siteId: initialSiteId,
         nationalIdNumber: '',
         nationalIdPhoto: null,
         nationalIdInfo: null,
         resume: null,
         certificates: []
      });
      setIsAddModalOpen(true);
      setAddStep(1);
   };

   const assignedDraftSite = sites.find(site => site.id === newEmpData.siteId);
   const draftCountryCode = normalizeCountryCode(
      getSiteCountryId(assignedDraftSite) || activeSite?.country || 'ET'
   );
   const draftManager = useEmployeeDrafts({
      countryCode: draftCountryCode,
      sites,
      newEmpData,
      setNewEmpData,
      addStep,
      setAddStep,
      addNotification,
      resetWizard,
      isWizardOpen: isAddModalOpen,
      onResumeDraft: () => setIsAddModalOpen(true),
      onStartNewCandidate: openBlankWizard
   });

   const handleOpenWizard = () => {
      draftManager.setActiveDraftId(null);
      openBlankWizard();
   };

   const handleRoleChange = (newRole: UserRole) => {
      const isRegional = ['regional_operations_manager', 'area_operations_manager', 'regional_supply_chain_manager', 'regional_hr_manager', 'regional_procurement_manager', 'regional_finance_manager', 'regional_merchandising_manager', 'regional_logistics_manager', 'regional_security_manager', 'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'].includes(user?.role || '');
      const userRegion = (user as any)?.regionCode || (user as any)?.region_code;
      const candidateSites = isRegional && userRegion
         ? sites.filter(s => s.regionCode === userRegion || (s as any).region_code === userRegion)
         : sites;

      const currentSite = sites.find(s => s.id === newEmpData.siteId);
      let nextSiteId = newEmpData.siteId;

      if (isCorporateHqDirectorateRole(newRole) && !isRegional) {
         const activeCountry = getSiteCountryId(currentSite || activeSite);
         const hqSite = candidateSites.find(
            s => String(s.code || '').toUpperCase() === `${activeCountry}-HQ`
         ) || candidateSites.find(
            s => String(s.code || '').toUpperCase().endsWith('-HQ')
         );
         if (hqSite) {
            nextSiteId = hqSite.id;
         }
      } else if (!currentSite || !canRoleBeAtSiteType(newRole, currentSite.type)) {
         const autoSiteId = autoSelectSiteForRole(newRole, candidateSites);
         if (autoSiteId) {
            nextSiteId = autoSiteId;
         }
      }

      const recommendedDept = getRecommendedDepartment(newRole);
      const newRank = getRoleHierarchy(newRole);
      setNewEmpData(prev => {
         const primaryMgr = prev.reportsToEmployeeId ? employees.find(e => e.id === prev.reportsToEmployeeId) : undefined;
         const funcMgr = prev.functionalManagerEmployeeId ? employees.find(e => e.id === prev.functionalManagerEmployeeId) : undefined;
         return {
            ...prev,
            role: newRole,
            jobTitle: getJobTitleForRole(newRole),
            siteId: nextSiteId,
            department: recommendedDept,
            reportsToEmployeeId: primaryMgr && getRoleHierarchy(primaryMgr.role) > newRank ? prev.reportsToEmployeeId : undefined,
            functionalManagerEmployeeId: funcMgr && getRoleHierarchy(funcMgr.role) > newRank ? prev.functionalManagerEmployeeId : undefined
         };
      });
      const locationDesc = getRoleLocationDescription(newRole);
      if (locationDesc) addNotification('info', `Role Selected: ${locationDesc}`);
   };

   const handleWizardNext = () => {
      const userRegion = (user as any)?.regionCode || (user as any)?.region_code;
      if (addStep === 1) {
         if (!newEmpData.firstName.trim() || !newEmpData.lastName.trim()) {
            addNotification('alert', 'First and Last Name are required.');
            return;
         }
         if (!newEmpData.siteId || !newEmpData.siteId.trim()) {
            addNotification('alert', 'Work location is mandatory. Please select a valid workplace location.');
            return;
         }
         const targetSite = sites.find(s => s.id === newEmpData.siteId);
         if (!targetSite) {
            addNotification('alert', 'The selected workplace location does not exist. Please select a valid location.');
            return;
         }
         const regErr = validateRegionalBoundary(user?.role, userRegion, targetSite);
         if (regErr) {
            addNotification('alert', regErr);
            return;
         }
      }
      if (addStep === 2) {
         if (!newEmpData.siteId || !newEmpData.siteId.trim()) {
            addNotification('alert', 'Work location is mandatory. Every employee must be assigned to an operating workplace location.');
            return;
         }
         const selectedSite = sites.find(s => s.id === newEmpData.siteId);
         if (!selectedSite) {
            addNotification('alert', 'Assigned workplace location does not exist in the system.');
            return;
         }
         const regErr = validateRegionalBoundary(user?.role, userRegion, selectedSite);
         if (regErr) {
            addNotification('alert', regErr);
            return;
         }
         const creatableRoles = getCreatableRoles();
         if (!creatableRoles.includes(newEmpData.role)) {
            const roleLabel = SYSTEM_ROLES.find(r => r.id === newEmpData.role)?.label || newEmpData.role;
            addNotification('alert', `Unauthorized: You cannot employ a ${roleLabel}. Hiring authority follows the role's primary reporting line.`);
            return;
         }
         const validationError = validateRoleSiteAssignment(newEmpData.role, selectedSite.type);
         if (validationError) {
            addNotification('alert', validationError);
            return;
         }
         if (isCorporateHqDirectorateRole(newEmpData.role) && isRegionalAdminFacilitySite(selectedSite)) {
            addNotification('alert', 'Corporate HQ directorate roles must be assigned to the country HQ site, not a regional administration office.');
            return;
         }
      }
      setAddStep(prev => Math.min(prev + 1, 5));
   };

   const handleWizardBack = () => {
      setAddStep(prev => Math.max(prev - 1, 1));
   };

   const handleFinalSubmit = async () => {
      if (isSubmittingRef.current) return 'Submission already in progress.';
      isSubmittingRef.current = true;
      setIsSubmitting(true);

      try {
         if (!newEmpData.firstName.trim() || !newEmpData.lastName.trim()) {
            const errorMsg = 'First and Last name are strictly required.';
            addNotification('alert', errorMsg);
            return errorMsg;
         }

         const selectedSite = sites.find(s => s.id === newEmpData.siteId);
         if (!selectedSite) {
            const errorMsg = 'Invalid workplace location. The assigned location does not exist in the system.';
            addNotification('alert', errorMsg);
            return errorMsg;
         }

         const userRegion = (user as any)?.regionCode || (user as any)?.region_code;
         const regErr = validateRegionalBoundary(user?.role, userRegion, selectedSite);
         if (regErr) {
            addNotification('alert', regErr);
            return regErr;
         }

         const creatableRoles = getCreatableRoles();
         if (!creatableRoles.includes(newEmpData.role)) {
            const roleLabel = SYSTEM_ROLES.find(r => r.id === newEmpData.role)?.label || newEmpData.role;
            const errorMsg = `Unauthorized: You cannot employ a ${roleLabel}. Hiring authority follows the role's primary reporting line.`;
            addNotification('alert', errorMsg);
            return errorMsg;
         }

         const validationError = validateRoleSiteAssignment(newEmpData.role, selectedSite.type);
         if (validationError) {
            addNotification('alert', validationError);
            return validationError;
         }
         if (isCorporateHqDirectorateRole(newEmpData.role) && isRegionalAdminFacilitySite(selectedSite)) {
            const errorMsg = 'Corporate HQ directorate roles must be assigned to the country HQ site, not a regional administration office.';
            addNotification('alert', errorMsg);
            return errorMsg;
         }

         return await submitEmployeeData();
      } catch (error: any) {
         const msg = error?.message || 'Unknown error';
         logger.error('useEmployeeWizard', 'Unexpected error during final submit:', error);
         addNotification('alert', `Failed to process candidate: ${msg}`);
         return msg;
      } finally {
         isSubmittingRef.current = false;
         setIsSubmitting(false);
      }
   };

   const submitEmployeeData = async () => {
      const isAutoApproved = user?.role === 'group_ceo';
      const initialStatus = isAutoApproved ? 'Active' : 'Pending Approval';
      const onboardingTier = isAutoApproved
         ? (quotaResult?.canAutoActivate ? 'FRONTLINE_FAST_TRACK' : 'HQ_GOVERNANCE')
         : 'HQ_GOVERNANCE';
      const quotaStatus = quotaResult?.canAutoActivate
         ? 'WITHIN_QUOTA'
         : (quotaResult ? 'EXCEEDED_QUOTA' : 'WITHIN_QUOTA');

      try {
         if (!newEmpData.siteId || !newEmpData.siteId.trim()) {
            throw new Error("Workplace location is mandatory. Every employee must be assigned to an operating location.");
         }
         const validatedSiteId = newEmpData.siteId.trim();
         const assignedSite = sites.find(s => s.id === validatedSiteId);
         const targetCountry = normalizeCountryCode(getSiteCountryId(assignedSite) || activeSite?.country || 'ET');
         const siteRegionCode = assignedSite?.region_code || (assignedSite as any)?.regionCode || undefined;
         const scopeLevel = resolveEmployeeScopeLevel(newEmpData.role, siteRegionCode);
         const assignedRegionCode = scopeLevel === 'REGIONAL'
            ? siteRegionCode
            : undefined;
         const employeeCode = await employeesService.getNextCode(targetCountry);
         let signupEmail = generateEmployeeEmail(employeeCode);
         let employeeId: string = crypto.randomUUID();

         // Account provisioning is performed once, after activation, in verified handover.
         const newEmp: Employee = {
            id: employeeId,
            code: employeeCode,
            siteId: validatedSiteId,
            reportsToEmployeeId: newEmpData.reportsToEmployeeId || undefined,
            functionalManagerEmployeeId: newEmpData.functionalManagerEmployeeId || undefined,
            regionCode: assignedRegionCode,
            region_code: assignedRegionCode,
            scopeLevel,
            name: `${newEmpData.firstName.trim()} ${newEmpData.lastName.trim()}`,
            jobTitle: (newEmpData.jobTitle || '').trim() || getJobTitleForRole(newEmpData.role),
            role: newEmpData.role,
            email: signupEmail,
            phone: newEmpData.phone || 'N/A',
            status: initialStatus,
            joinDate: newEmpData.joinDate,
            department: newEmpData.department,
            avatar: newEmpData.avatar || `https://ui-avatars.com/api/?name=${newEmpData.firstName}+${newEmpData.lastName}&background=random`,
            performanceScore: 100,
            specialization: newEmpData.specialization || 'Generalist',
            salary: parseFloat(newEmpData.salary) || 0,
            attendanceRate: 100,
            badges: [...(isAutoApproved ? ['New Recruit'] : ['Pending HR Review']), ...(newEmpData.createAppAccount === false ? ['No App Account'] : [])],
            address: newEmpData.address,
            emergencyContact: newEmpData.emergencyContact,
            nationalIdNumber: newEmpData.nationalIdNumber || undefined,
            nationalIdPhoto: newEmpData.nationalIdPhoto || undefined,
            resumeUrl: newEmpData.resume?.name || undefined,
            quotaApprovedBy: isAutoApproved && quotaResult?.canAutoActivate ? (user?.name || user?.role) : undefined,
            onboardingTier,
            quotaStatus
         };

         const result = addEmployee(newEmp);
         if (result instanceof Promise) await result;
         draftManager.handleFinalSubmitSuccess();

         if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('employee:created', { detail: { employee: newEmp } }));
            window.dispatchEvent(new CustomEvent('employee:updated'));
         }

         // Persist onboarding documents (non-blocking if local storage is full)
         try {
            persistCandidateDocuments(employeeId, newEmpData);
         } catch (docErr) {
            logger.warn('useEmployeeWizard', 'Failed to persist candidate documents locally', { error: docErr });
         }

         // Zero-Trust audit log under Rule 5 (non-blocking after confirmed DB save so slow GPS never hangs the last step)
         let cachedGpsLocation: string | undefined;
         try {
            cachedGpsLocation = sessionStorage.getItem('siifmart_login_location') || undefined;
         } catch {
            cachedGpsLocation = undefined;
         }
         void systemLogsService.create({
            action: isAutoApproved ? 'EMPLOYEE_ONBOARDED' : 'CANDIDATE_DRAFT_SUBMITTED_TO_HR',
            module: 'HR',
            site_id: validatedSiteId,
            country_code: targetCountry,
            user_name: user?.name || 'Unknown',
            employee_id: user?.id,
            gps_location: cachedGpsLocation,
            details: {
               candidateName: `${newEmpData.firstName} ${newEmpData.lastName}`,
               role: newEmpData.role,
               siteId: validatedSiteId,
               status: initialStatus,
               onboardingTier,
               quotaStatus,
               submittedByRole: user?.role
            }
         }).catch(err => {
            logger.warn('useEmployeeWizard', 'Failed to record audit log', { error: err });
         });

         resetWizard();

         if (isAutoApproved && quotaResult?.canAutoActivate) {
            addNotification('success', `Frontline Fast-Track Active!\n\n${newEmpData.firstName} has been activated immediately within pre-approved site quota.`);
         } else if (isAutoApproved) {
            addNotification('success', `Employee Profile Created!\n\n${newEmpData.firstName} has been onboarded successfully.`);
         } else {
            addNotification('success', `Candidate proposal submitted for HR review.\n\n${newEmpData.firstName} ${newEmpData.lastName} remains pending until HR sign-off.`);
         }
         return null;
      } catch (error: any) {
         logger.error('useEmployeeWizard', 'Failed to submit candidate:', error);
         addNotification('alert', `Failed to process candidate: ${error.message || 'Unknown error'}`);
         return error.message || 'Unknown error';
      }
   };

   const canAdjustPayroll = ['group_ceo', 'country_hr_director', 'hr_generalist', 'country_managing_director'].includes(user?.role || '');

   return {
      addStep, setAddStep, isSubmitting, setIsSubmitting, isAddModalOpen, setIsAddModalOpen,
      newEmpData, setNewEmpData, availableRoles, availableDepartments, hiringSites: sites,
      resetWizard, handleOpenWizard, handleRoleChange, handleFinalSubmit,
      getCreatableRoles, handleWizardNext, handleWizardBack, canAdjustPayroll,
      ...draftManager,
      quotaResult,
      isDirectOnboarding: isDirectOnboardingAuthorized(user?.role, newEmpData.role, Boolean(quotaResult?.canAutoActivate))
   };
}
