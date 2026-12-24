import { FloorAuditTimeline } from './fulfillment/discrepancies/FloorAuditTimeline';
import React from 'react';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { useGamification } from '../contexts/GamificationContext';
import { hasPermission } from '../utils/permissions';
import { getRoleHierarchy, isManagerialRole } from '../utils/roles';
import { canEmployRole } from '../utils/roleHiring';
import { PASSWORD_ADMIN_ROLES } from '../supabase/functions/admin-reset-password/policy';
import { isSovereignCEO } from '../utils/employeeGovernance';
import { useStaffProfile } from '../hooks/useStaffProfile';
import { AlertCircle, CheckCircle, Key } from 'lucide-react';

import StaffProfileHeader from './staff-profile/StaffProfileHeader';
import StaffProfileNavigation from './staff-profile/StaffProfileNavigation';
import OverviewTab from './staff-profile/tabs/OverviewTab';
import GamificationTab from './staff-profile/tabs/GamificationTab';
import TasksTab from './staff-profile/tabs/TasksTab';
import TimeOffTab from './staff-profile/tabs/TimeOffTab';
import DocumentsTab from './staff-profile/tabs/DocumentsTab';
import PayrollTab from './staff-profile/tabs/PayrollTab';
import SettingsTab from './staff-profile/tabs/SettingsTab';

import ResetPasswordModal from './staff-profile/modals/ResetPasswordModal';
import SendMessageModal from './staff-profile/modals/SendMessageModal';
import AdjustSalaryModal from './staff-profile/modals/AdjustSalaryModal';
import { RequestTimeOffModal } from './staff-profile/modals/RequestTimeOffModal';
import { PayslipModal } from './staff-profile/modals/PayslipModal';
import { CredentialHandoverModal } from './employees/CredentialHandoverModal';
import EmployeeIDCard from './EmployeeIDCard';
import ImageEditorModal from './ImageEditorModal';
import { Employee } from '../types';

interface StaffProfileViewProps {
    employee: Employee;
    isOwnProfile?: boolean;
    onClose?: () => void;
    onRequestPhotoChange?: () => void;
    // Termination props passed from Employees.tsx
    terminateInput?: string;
    setTerminateInput?: (val: string) => void;
    handleConfirmTermination?: () => void;
    onApprove?: () => void;
}

export default function StaffProfileView(props: StaffProfileViewProps) {
    const { employee, isOwnProfile = false, onClose, onRequestPhotoChange } = props;
    const { user, updateUserAvatar, onlineIds } = useStore();
    const { tasks: allTasks, setTasks, sites, employees, addNotification, updateEmployee, settings, getStorePoints } = useData();
    const pointsSite = sites.find(site => site.id === (employee.siteId || employee.site_id));
    const pointsConfig = pointsSite?.country ? settings.countryConfigs?.[pointsSite.country] : undefined;
    const canViewPoints = employee.status?.toLowerCase() === 'active' && pointsSite?.warehouseBonusEnabled !== false &&
        (pointsSite?.type === 'Warehouse' ? pointsConfig?.bonusEnabled !== false :
            pointsSite?.type === 'Distribution Center' && pointsConfig?.dcPointsEnabled !== false);

    const { getWorkerPoints } = useGamification();

    const profile = useStaffProfile({
        employee, user, allTasks, setTasks, updateEmployee, addNotification, updateUserAvatar
    });

    const [isHandoverOpen, setIsHandoverOpen] = React.useState(false);
    const [handoverCompletedAt, setHandoverCompletedAt] = React.useState<string | null>(null);
    const isOnline = onlineIds.has(employee.id);

    React.useEffect(() => {
        setIsHandoverOpen(false);
        setHandoverCompletedAt(null);
    }, [employee.id]);

    // Permission Logic & Hierarchy Enforcement
    const userRoleLevel = user ? getRoleHierarchy(user.role) : 0;
    const targetRoleLevel = getRoleHierarchy(employee.role);
    const isTargetCEO = isSovereignCEO(employee.role);
    const isActorCEO = isSovereignCEO(user?.role);
    const isSuperiorToTarget = userRoleLevel > targetRoleLevel;
    const hasPendingHandover = employee.status === 'Active' &&
        !employee.credentialsHandedOverAt &&
        !(employee as any).credentials_handed_over_at &&
        !handoverCompletedAt &&
        !(Array.isArray(employee.badges) && employee.badges.includes('No App Account'));
    const canHandoverAccess = !isOwnProfile &&
        hasPendingHandover &&
        Boolean(user?.role && (isManagerialRole(user.role) || user.role === 'hr_generalist')) &&
        (isActorCEO || (!isTargetCEO && isSuperiorToTarget));

    // Subordinate roles (including Country MD) cannot manage or adjust Global CEO.
    // Non-CEOs cannot manage anyone of equal or higher hierarchy. Self cannot manage self.
    const canManageTarget = !isOwnProfile && (isActorCEO || (hasPermission(user?.role, 'EDIT_EMPLOYEE') && !isTargetCEO && isSuperiorToTarget));
    const canManageTasks = hasPermission(user?.role, 'EDIT_EMPLOYEE') && (isActorCEO || !isTargetCEO);
    const canViewPayroll = hasPermission(user?.role, 'VIEW_PAYROLL') || isOwnProfile;
    const canTerminate = (['group_ceo', 'country_managing_director', 'hr_generalist', 'country_hr_director', 'regional_hr_manager', 'regional_operations_manager', 'country_operations_director'].includes(user?.role || '')) && userRoleLevel > targetRoleLevel && !isOwnProfile && !isTargetCEO;
    const canDelete = user?.role === 'group_ceo' && userRoleLevel > targetRoleLevel && !isOwnProfile && !isTargetCEO;
    const canApprove = (['group_ceo', 'country_managing_director', 'hr_generalist', 'country_hr_director', 'regional_hr_manager', 'regional_operations_manager', 'country_operations_director'].includes(user?.role || '')) &&
        canEmployRole(user?.role, employee.role) &&
        employee.status === 'Pending Approval' &&
        !isOwnProfile && !isTargetCEO;

    const handleApprove = () => {
        if (props.onApprove) {
            props.onApprove();
        } else {
            handleDirectApprove();
        }
    };

    const handleDirectApprove = async () => {
        try {
            await updateEmployee({ ...employee, status: 'Active' }, user?.name || 'Admin');
            addNotification('success', `Approved: ${employee.name} is now Active.`);
        } catch (err: any) {
            addNotification('alert', `Failed to approve employee: ${err?.message || 'Unknown error'}`);
        }
    };

    const siteName = sites.find(s => s.id === employee.siteId || s.id === (employee as any).site_id)?.name || 'Headquarters';
    const currencySymbol = (employee as any).salaryCurrency || settings?.currency || 'ETB';

    const canResetPassword = !isOwnProfile &&
        employee.status === 'Active' &&
        !isTargetCEO &&
        Boolean(user?.role && PASSWORD_ADMIN_ROLES.includes(user.role)) &&
        (isActorCEO || userRoleLevel > targetRoleLevel);

    return (
        <div className="space-y-5 sm:space-y-6">
            <StaffProfileHeader
                employee={employee} sites={sites} isOwnProfile={isOwnProfile} canManageEmployees={canManageTarget}
                canResetPassword={canResetPassword} canTerminate={canTerminate} canDelete={canDelete}
                canApprove={canApprove} onApprove={handleApprove}
                canHandoverAccess={canHandoverAccess} onHandoverAccess={() => setIsHandoverOpen(true)}
                isOnline={isOnline}
                onPhotoRequest={onRequestPhotoChange || (() => profile.profilePhotoInputRef.current?.click())}
                onIdCard={() => profile.setIdCardOpen(true)} onMessage={() => profile.setIsMessageModalOpen(true)}
                onResetPassword={() => profile.setIsPasswordModalOpen(true)}
                onTerminate={props.handleConfirmTermination || (() => {})} onDelete={() => {}}
                photoInputRef={profile.profilePhotoInputRef} handleProfilePhotoSelect={profile.handleProfilePhotoSelect}
            />

            {employee.status === 'Pending Approval' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] flex items-center justify-center shrink-0">
                            <AlertCircle size={18} />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">Pending Onboarding Approval</h4>
                            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                                This employee was onboarded with "Pending Approval" status and requires HR or Group Chief Executive Officer sign-off before being granted active system access.
                            </p>
                        </div>
                    </div>
                    {canApprove && (
                        <button
                            type="button"
                            onClick={handleApprove}
                            className="min-h-11 px-4 rounded-xl bg-[var(--theme-accent)] hover:opacity-95 text-[var(--theme-text-primary)] font-semibold text-xs flex items-center gap-2 transition-all shrink-0 cursor-pointer shadow-xs active:scale-[0.98]"
                        >
                            <CheckCircle size={15} />
                            <span>Approve Talent</span>
                        </button>
                    )}
                </div>
            )}

            {canHandoverAccess && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] flex items-center justify-center shrink-0">
                            <Key size={18} />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">Login Access Pending Handover</h4>
                            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                                {employee.name} is active, but login credentials have not been handed over yet. Prepare login access to issue a one-time temporary password slip.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsHandoverOpen(true)}
                        className="min-h-11 px-4 rounded-xl bg-[var(--theme-accent)] hover:opacity-95 text-[var(--theme-accent-contrast)] font-semibold text-xs flex items-center gap-2 transition-all shrink-0 cursor-pointer shadow-xs active:scale-[0.98]"
                    >
                        <Key size={15} />
                        <span>Hand Over Access</span>
                    </button>
                </div>
            )}

            <StaffProfileNavigation
                activeProfileTab={profile.activeProfileTab} setActiveProfileTab={profile.setActiveProfileTab}
                canViewPoints={canViewPoints} canViewPayroll={canViewPayroll} canViewDocuments={canManageTarget || isOwnProfile}
            />

            <div className="min-h-[400px]">
                {(profile.activeProfileTab === 'tasks' || (profile.activeProfileTab === 'gamification' && canViewPoints))&&<FloorAuditTimeline scope={{kind:'employee',id:employee.id,siteId:employee.siteId||'',country:sites.find(s=>s.id===employee.siteId)?.country||''}}/>}
                {profile.activeProfileTab === 'overview' && (
                    <OverviewTab
                        employee={employee}
                        employeeTasks={allTasks.filter(t => t.assignedTo === employee.id)}
                        sites={sites}
                        employees={employees}
                        isOwnProfile={isOwnProfile}
                    />
                )}
                {canViewPoints && profile.activeProfileTab === 'gamification' && (
                    <GamificationTab
                        employee={employee}
                        settings={settings}
                        sites={sites}
                        getWorkerPoints={getWorkerPoints}
                        getStorePoints={getStorePoints}
                    />
                )}
                {profile.activeProfileTab === 'tasks' && (
                    <TasksTab
                        canManageEmployees={canManageTasks}
                        isOwnProfile={isOwnProfile}
                        employeeTasks={allTasks.filter(t => t.assignedTo === employee.id)}
                        newTaskTitle={profile.newTaskTitle}
                        setNewTaskTitle={profile.setNewTaskTitle}
                        newTaskPriority={profile.newTaskPriority}
                        setNewTaskPriority={profile.setNewTaskPriority}
                        handleAddTask={profile.handleAddTask}
                        handleCompleteTask={profile.handleCompleteTask}
                    />
                )}
                {profile.activeProfileTab === 'timeoff' && (
                    <TimeOffTab
                        isOwnProfile={isOwnProfile}
                        canManageEmployees={canManageTarget}
                        leaveRequests={profile.leaveRequests}
                        onRequestTimeOff={() => profile.setIsTimeOffModalOpen(true)}
                        onApproveRequest={profile.handleApproveLeave}
                        onRejectRequest={profile.handleRejectLeave}
                        countryCode={employee.country || (employee as any).country_code || 'ET'}
                    />
                )}
                {profile.activeProfileTab === 'docs' && (canManageTarget || isOwnProfile) && (
                    <DocumentsTab
                        documents={profile.documents}
                        documentInputRef={profile.documentInputRef}
                        handleDocumentUpload={profile.handleDocumentUpload}
                        canUpload={canManageTarget || isOwnProfile}
                    />
                )}
                {profile.activeProfileTab === 'payroll' && canViewPayroll && (
                    <PayrollTab
                        employee={employee}
                        canManageEmployees={canManageTarget}
                        handleEditSalary={() => profile.setIsSalaryModalOpen(true)}
                        onViewPayslip={profile.handleViewPayslip}
                    />
                )}
                {profile.activeProfileTab === 'settings' && (
                    <SettingsTab
                        employee={employee}
                        sites={sites}
                        canEditStaff={canManageTarget}
                        isOwnProfile={isOwnProfile}
                        currentUser={user}
                        updateEmployee={updateEmployee}
                        currentPasswordInput={''}
                        setCurrentPasswordInput={() => {}}
                        newPasswordInput={profile.newPasswordInput}
                        setNewPasswordInput={profile.setNewPasswordInput}
                        confirmPasswordInput={profile.confirmPasswordInput}
                        setConfirmPasswordInput={profile.setConfirmPasswordInput}
                        isChangingPassword={profile.isChangingPassword}
                        handleUpdatePassword={profile.handleUpdatePassword}
                    />
                )}
            </div>

            {/* ACTION MODALS */}
            {profile.isMessageModalOpen && (
                <SendMessageModal
                    isOpen={profile.isMessageModalOpen}
                    onClose={() => profile.setIsMessageModalOpen(false)}
                    employee={employee}
                    messageInput={profile.messageInput}
                    setMessageInput={profile.setMessageInput}
                    handleConfirmSendMessage={() => {
                        profile.setIsMessageModalOpen(false);
                        addNotification('success', 'Message sent.');
                    }}
                />
            )}
            {profile.isPasswordModalOpen && (
                <ResetPasswordModal
                    isOpen={profile.isPasswordModalOpen}
                    onClose={() => profile.setIsPasswordModalOpen(false)}
                    employee={employee}
                    showResetPassword={true}
                    setShowResetPassword={() => {}}
                    passwordInput={profile.passwordInput}
                    setPasswordInput={profile.setPasswordInput}
                    handleConfirmResetPassword={profile.handleConfirmResetPassword}
                    isResetting={profile.isResetting}
                />
            )}
            {profile.isSalaryModalOpen && (
                <AdjustSalaryModal
                    isOpen={profile.isSalaryModalOpen}
                    onClose={() => profile.setIsSalaryModalOpen(false)}
                    employee={employee}
                    salaryInput={profile.salaryInput}
                    setSalaryInput={profile.setSalaryInput}
                    onSuccess={() => {
                        profile.setIsSalaryModalOpen(false);
                    }}
                />
            )}
            {profile.idCardOpen && (
                <EmployeeIDCard
                    employee={employee}
                    siteCode={sites.find(s => s.id === employee.siteId)?.code || 'HQ'}
                    onClose={() => profile.setIdCardOpen(false)}
                />
            )}
            {profile.isEditorOpen && profile.pendingImageSrc && (
                <ImageEditorModal
                    isOpen={profile.isEditorOpen}
                    imageSrc={profile.pendingImageSrc}
                    onClose={() => {
                        profile.setIsEditorOpen(false);
                        profile.setPendingImageSrc(null);
                    }}
                    onSave={(croppedResult) => {
                        profile.handleSaveEditedPhoto(croppedResult);
                    }}
                />
            )}
            {profile.isTimeOffModalOpen && (
                <RequestTimeOffModal
                    isOpen={profile.isTimeOffModalOpen}
                    onClose={() => profile.setIsTimeOffModalOpen(false)}
                    onSubmit={profile.handleRequestTimeOff}
                />
            )}
            {profile.isPayslipModalOpen && profile.selectedPayslip && (
                <PayslipModal
                    isOpen={profile.isPayslipModalOpen}
                    onClose={() => profile.setIsPayslipModalOpen(false)}
                    employee={employee}
                    payslip={profile.selectedPayslip}
                    siteName={siteName}
                    currencySymbol={currencySymbol}
                />
            )}
            {isHandoverOpen && (
                <CredentialHandoverModal
                    employee={employee}
                    isOpen={isHandoverOpen}
                    onClose={() => setIsHandoverOpen(false)}
                    onHandoverComplete={() => {
                        setHandoverCompletedAt(new Date().toISOString());
                        if (typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('employee:updated'));
                        }
                    }}
                />
            )}
        </div>
    );
}
