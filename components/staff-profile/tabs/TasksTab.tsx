import { CheckCircle2, Plus } from 'lucide-react';
import type { EmployeeTask } from '../../../types';
import PersonalProfileSectionState from '../PersonalProfileSectionState';

interface TasksTabProps {
    canAssign: boolean;
    canComplete: boolean;
    employeeTasks: EmployeeTask[];
    newTaskTitle: string;
    setNewTaskTitle: (value: string) => void;
    newTaskPriority: EmployeeTask['priority'];
    setNewTaskPriority: (value: EmployeeTask['priority']) => void;
    handleAddTask: () => Promise<void>;
    handleCompleteTask: (id: string) => Promise<void>;
    isSavingTask: boolean;
    completingTaskId: string | null;
    isLoading: boolean;
    hasError: boolean;
    retry: () => void;
}

export default function TasksTab({
    canAssign, canComplete, employeeTasks, newTaskTitle, setNewTaskTitle, newTaskPriority, setNewTaskPriority,
    handleAddTask, handleCompleteTask, isSavingTask, completingTaskId, isLoading, hasError, retry
}: TasksTabProps) {
    return (
        <section className="space-y-4">
            <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Assigned tasks</h3>
            {canAssign && (
                <form className="ui-panel flex flex-col gap-3 p-4 sm:flex-row" onSubmit={event => { event.preventDefault(); void handleAddTask(); }}>
                    <input aria-label="Task title" className="ui-input min-h-11 min-w-0 flex-1" value={newTaskTitle}
                        onChange={event => setNewTaskTitle(event.target.value)} placeholder="Task title" />
                    <select aria-label="Task priority" className="ui-input min-h-11" value={newTaskPriority}
                        onChange={event => setNewTaskPriority(event.target.value as EmployeeTask['priority'])}>
                        <option value="Low">Low priority</option>
                        <option value="Medium">Medium priority</option>
                        <option value="High">High priority</option>
                    </select>
                    <button type="submit" disabled={!newTaskTitle.trim() || isSavingTask} className="ui-action ui-action--primary min-h-11 gap-2">
                        <Plus size={16} aria-hidden="true" />{isSavingTask ? 'Assigning…' : 'Assign task'}
                    </button>
                </form>
            )}
            <PersonalProfileSectionState loading={isLoading} error={hasError} retry={retry} resource="tasks" empty={employeeTasks.length === 0 ? 'No assigned tasks.' : undefined} />
            {employeeTasks.length > 0 && !hasError && !isLoading && <ul className="ui-panel divide-y divide-[var(--theme-border)]">
                {employeeTasks.map(task => (
                    <li key={task.id} className="flex flex-wrap items-center gap-3 p-4">
                        <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium text-[var(--theme-text-primary)]">{task.title}</p>
                            <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">
                                {task.status} · {task.priority} priority{task.dueDate && <> · Due <time dateTime={task.dueDate}>{task.dueDate}</time></>}
                            </p>
                        </div>
                        {canComplete && task.status !== 'Completed' && (
                            <button type="button" className="ui-action ui-action--secondary min-h-11 gap-2" disabled={completingTaskId !== null}
                                onClick={() => void handleCompleteTask(task.id)}>
                                <CheckCircle2 size={16} aria-hidden="true" />{completingTaskId === task.id ? 'Saving…' : 'Complete'}
                            </button>
                        )}
                    </li>
                ))}
            </ul>}
        </section>
    );
}
