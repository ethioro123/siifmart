import { useState, useRef, useEffect } from 'react';
import { Employee, EmployeeTask } from '../types';
import { authService } from '../services/auth.service';
import { employeesService } from '../services/employees.service';
import { tasksService } from '../services/tasks.service';
import { getRoleHierarchy } from '../utils/roles';
import { isSovereignCEO } from '../utils/employeeGovernance';

interface UseStaffProfileProps {
    employee: Employee;
    user: any;
    allTasks: EmployeeTask[];
    setTasks: (tasks: EmployeeTask[] | ((prev: EmployeeTask[]) => EmployeeTask[])) => void;
    onProfileChanged?: () => void;
    addNotification: (type: 'success' | 'alert' | 'info', message: string) => void;
    updateUserAvatar: (url: string) => void;
}

export function useStaffProfile({
    employee,
    user,
    allTasks,
    setTasks,
    onProfileChanged,
    addNotification,
    updateUserAvatar
}: UseStaffProfileProps) {
    const [activeProfileTab, setActiveProfileTab] = useState('overview');
    const [isMessageModalOpen, setIsMessageModalOpen] = useState(false);
    const [messageInput, setMessageInput] = useState('');
    const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
    const [salaryInput, setSalaryInput] = useState('');
    const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [isChangingPassword, setIsChangingPassword] = useState(false);
    const [idCardOpen, setIdCardOpen] = useState(false);

    // Password fields
    const [newPasswordInput, setNewPasswordInput] = useState('');
    const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
    const [passwordInput, setPasswordInput] = useState('');

    // Photo avatar editor
    const [savedAvatar, setSavedAvatar] = useState<string | null>(null);
    const [pendingImageSrc, setPendingImageSrc] = useState<string | null>(null);
    const [isEditorOpen, setIsEditorOpen] = useState(false);

    // Tasks state
    const [newTaskTitle, setNewTaskTitle] = useState('');
    const [newTaskPriority, setNewTaskPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
    const [isSavingTask, setIsSavingTask] = useState(false);
    const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
    const [tasksStatus, setTasksStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [taskRefresh, setTaskRefresh] = useState(0);
    const [employeeTasks, setEmployeeTasks] = useState<EmployeeTask[]>([]);

    const profilePhotoInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        let isMounted = true;
        setTasksStatus('loading');
        tasksService.getByEmployee(employee.id).then(empTasks => {
            if (!isMounted || !Array.isArray(empTasks)) return;
            setEmployeeTasks(empTasks);
            setTasks(prevTasks => {
                const currentTasks = Array.isArray(prevTasks) ? prevTasks : allTasks;
                const loadedIds = new Set(empTasks.map(task => task.id));
                return [...currentTasks.filter(task => !loadedIds.has(task.id)), ...empTasks];
            });
            setTasksStatus('ready');
        }).catch(() => { if (isMounted) setTasksStatus('error'); });
        return () => { isMounted = false; };
    }, [employee.id, taskRefresh]);

    const handleAddTask = async () => {
        if (!newTaskTitle.trim() || isSavingTask) return;
        setIsSavingTask(true);
        const targetSiteId = employee.siteId || (employee as any).site_id || user?.siteId || (user as any).site_id;
        const targetRegionCode = employee.regionCode || (employee as any).region_code || user?.regionCode || (user as any).region_code;
        const dueDate = new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];

        try {
            const savedTask = await tasksService.create({
                title: newTaskTitle.trim(),
                description: 'Manual Assignment',
                assignedTo: employee.id,
                status: 'Pending',
                priority: newTaskPriority,
                dueDate,
                siteId: targetSiteId,
                createdBy: user?.name || user?.id || 'Manager',
                regionCode: targetRegionCode,
                taskType: 'GENERAL'
            });

            if (savedTask && savedTask.id) {
                setEmployeeTasks(current => [savedTask, ...current.filter(task => task.id !== savedTask.id)]);
                setTasks(prevTasks => {
                    const current = Array.isArray(prevTasks) ? prevTasks : allTasks;
                    return [...current.filter(t => t.id !== savedTask.id), savedTask];
                });
                setNewTaskTitle('');
                addNotification('success', `Task assigned to ${employee.name}`);
            } else {
                addNotification('alert', 'Failed to assign task. Please verify site assignment and permissions.');
            }
        } catch (error: any) {
            addNotification('alert', error?.message || 'Failed to assign task.');
        } finally {
            setIsSavingTask(false);
        }
    };

    const handleCompleteTask = async (taskId: string) => {
        if (completingTaskId) return;
        setCompletingTaskId(taskId);
        try {
            const updated = await tasksService.update(taskId, { status: 'Completed' });
            if (updated) {
                setEmployeeTasks(current => current.map(task => task.id === taskId ? updated : task));
                setTasks(prevTasks => {
                    const current = Array.isArray(prevTasks) ? prevTasks : allTasks;
                    return current.map(t => t.id === taskId ? updated : t);
                });
                addNotification('success', 'Task marked as completed');
            } else {
                addNotification('alert', 'Failed to complete task. Please check permissions.');
            }
        } catch (error: any) {
            addNotification('alert', error?.message || 'Failed to complete task.');
        } finally {
            setCompletingTaskId(null);
        }
    };

    const handleConfirmResetPassword = async () => {
        const isTargetCEO = isSovereignCEO(employee.role);
        const isActorCEO = isSovereignCEO(user?.role);
        const userLevel = user?.role ? getRoleHierarchy(user.role) : 0;
        const targetLevel = getRoleHierarchy(employee.role);

        if ((isTargetCEO && !isActorCEO) || (!isActorCEO && userLevel <= targetLevel)) {
            addNotification('alert', 'Hierarchy Violation: You are not authorized to reset the password of this employee.');
            return;
        }

        if (passwordInput.length < 6 || passwordInput.length > 12) {
            addNotification('alert', 'Password must be between 6 and 12 characters');
            return;
        }
        setIsResetting(true);
        try {
            await authService.adminResetPassword(employee.id, passwordInput);
            setPasswordInput('');
            setIsPasswordModalOpen(false);
            addNotification('success', `Password updated for ${employee.name}`);
        } catch (error: any) {
            addNotification('alert', error.message || 'Failed to reset password');
        } finally {
            setIsResetting(false);
        }
    };

    const handleUpdatePassword = async () => {
        if (isChangingPassword) return;
        if (newPasswordInput.length < 6) {
            addNotification('alert', 'Enter a password with at least six characters');
            return;
        }
        if (newPasswordInput !== confirmPasswordInput) {
            addNotification('alert', 'Passwords do not match');
            return;
        }
        setIsChangingPassword(true);
        try {
            await authService.updatePassword(newPasswordInput);
            addNotification('success', 'Your password has been updated successfully!');
            setNewPasswordInput('');
            setConfirmPasswordInput('');
        } catch (error: any) {
            addNotification('alert', error.message || 'Failed to update password');
        } finally {
            setIsChangingPassword(false);
        }
    };

    const handleProfilePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/') || file.size > 10 * 1048576) {
            addNotification('alert', 'Choose an image up to 10 MB');
            return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
            const result = reader.result as string;
            setPendingImageSrc(result);
            setIsEditorOpen(true);
        };
        reader.onerror = () => addNotification('alert', 'Could not open the selected photo');
        reader.readAsDataURL(file);
    };

    const handleSaveEditedPhoto = async (croppedResult: string) => {
        try {
            const saved = await employeesService.update(employee.id, { avatar: croppedResult });
            if (!saved.avatar) throw new Error('Profile photo update was not confirmed');
            setSavedAvatar(saved.avatar);
            if (user?.id === employee.id) updateUserAvatar(saved.avatar);
            onProfileChanged?.();
            addNotification('success', 'Profile photo updated successfully!');
        } catch (error: any) {
            addNotification('alert', error.message || 'Failed to update profile photo');
            throw error;
        }
    };

    return {
        activeProfileTab, setActiveProfileTab,
        isMessageModalOpen, setIsMessageModalOpen,
        messageInput, setMessageInput,
        isSalaryModalOpen, setIsSalaryModalOpen,
        salaryInput, setSalaryInput,
        isPasswordModalOpen, setIsPasswordModalOpen,
        isResetting, isChangingPassword,
        idCardOpen, setIdCardOpen,
        newPasswordInput, setNewPasswordInput,
        confirmPasswordInput, setConfirmPasswordInput,
        passwordInput, setPasswordInput,
        profilePhotoInputRef, savedAvatar,
        pendingImageSrc, setPendingImageSrc,
        isEditorOpen, setIsEditorOpen,
        newTaskTitle, setNewTaskTitle,
        newTaskPriority, setNewTaskPriority,
        employeeTasks, isSavingTask, completingTaskId, tasksStatus, retryTasks: () => setTaskRefresh(value => value + 1),
        handleAddTask, handleCompleteTask,
        handleConfirmResetPassword, handleUpdatePassword, handleProfilePhotoSelect,
        handleSaveEditedPhoto
    };
}
