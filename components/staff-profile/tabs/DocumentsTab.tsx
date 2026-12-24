import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Upload } from 'lucide-react';
import { useStore } from '../../../contexts/CentralStore';
import { employeeDocumentsService } from '../../../services/employee-documents.service';
import type { DocumentType } from '../../../types/hr-zero-trust';
import PersonalProfileSectionState from '../PersonalProfileSectionState';

interface DocumentsTabProps {
    employeeId: string;
    country: string;
    canUpload: boolean;
}

const documentTypes: DocumentType[] = [
    'Other', 'National ID', 'Passport', 'Driver License', 'Resume / CV', 'Employment Contract',
    'Police Clearance', 'Educational Certificate'
];
const acceptedTypes = [
    'application/pdf', 'image/jpeg', 'image/png', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
];
const formatSize = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

export default function DocumentsTab({ employeeId, country, canUpload }: DocumentsTabProps) {
    const { user, showToast } = useStore();
    const cache = useQueryClient();
    const input = useRef<HTMLInputElement>(null);
    const category = useRef<HTMLSelectElement>(null);
    const queryKey = ['profile-documents', user?.id, employeeId, country];
    const documents = useQuery({
        queryKey,
        queryFn: () => employeeDocumentsService.listDocumentSummaries(employeeId, country),
        enabled: Boolean(user?.id && country),
        retry: false
    });
    const upload = useMutation({
        mutationFn: async ({ file, type }: { file: File; type: DocumentType }) => {
            const fileUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('File could not be read'));
                reader.onerror = () => reject(new Error('File could not be read'));
                reader.readAsDataURL(file);
            });
            return employeeDocumentsService.addDocument({
                employee_id: employeeId, country_code: country, name: file.name, doc_type: type,
                file_url: fileUrl, file_size: file.size, mime_type: file.type, uploaded_by: user!.name
            });
        },
        onSuccess: () => {
            void cache.invalidateQueries({ queryKey });
            showToast('Document uploaded', 'success');
        }
    });
    const download = useMutation({
        mutationFn: async (doc: { id: string; name: string }) => {
            const href = await employeeDocumentsService.getDocumentFile(doc.id, employeeId, country);
            const url = new URL(href);
            const isDocumentData = acceptedTypes.some(type => href.startsWith(`data:${type};base64,`));
            if (url.protocol !== 'https:' && !isDocumentData) throw new Error('Unsupported file link');
            const link = document.createElement('a');
            link.href = href;
            link.download = doc.name;
            if (!isDocumentData) {
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
            }
            link.click();
        },
        onError: () => showToast('Could not open this document', 'error')
    });

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Personnel documents</h3>
                {canUpload && country && (
                    <div className="flex flex-wrap items-center gap-2">
                        <select ref={category} aria-label="Document type" className="ui-input min-h-11">
                            {documentTypes.map(type => <option key={type}>{type}</option>)}
                        </select>
                        <button type="button" className="ui-action ui-action--secondary min-h-11 gap-2" disabled={upload.isPending} onClick={() => input.current?.click()}>
                            <Upload size={16} aria-hidden="true" />{upload.isPending ? 'Uploading…' : 'Upload document'}
                        </button>
                        <input ref={input} type="file" hidden aria-label="Choose a personnel document" accept={acceptedTypes.join(',')} onChange={event => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = '';
                            if (!file) return;
                            if (!acceptedTypes.includes(file.type) || file.size === 0 || file.size > 5 * 1048576) {
                                showToast('Choose a PDF, JPEG, PNG, or Word file up to 5 MB', 'error');
                                return;
                            }
                            upload.mutate({ file, type: (category.current?.value || 'Other') as DocumentType });
                        }} />
                    </div>
                )}
            </div>
            {upload.isError && <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">Upload failed. Choose the file again to retry.</p>}
            {!country ? <p className="text-sm text-[var(--theme-text-secondary)]">Documents require a recorded workplace country.</p> : (
                <PersonalProfileSectionState loading={documents.isPending} error={documents.isError} retry={() => void documents.refetch()} resource="documents" empty={documents.data?.length === 0 ? 'No documents on file.' : undefined} />
            )}
            {Boolean(documents.data?.length) && <ul className="ui-panel divide-y divide-[var(--theme-border)]">
                {documents.data?.map(doc => (
                    <li key={doc.id} className="flex items-center gap-3 px-4 py-3">
                        <FileText size={20} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium text-[var(--theme-text-primary)]">{doc.name}</p>
                            <p className="text-xs text-[var(--theme-text-secondary)]">
                                {doc.doc_type} · {new Date(doc.created_at).toLocaleDateString()}{doc.file_size ? ` · ${formatSize(doc.file_size)}` : ''}{doc.verified ? ' · Verified' : ''}
                            </p>
                        </div>
                        <button type="button" className="ui-action ui-action--secondary min-h-11 min-w-11" disabled={download.isPending} aria-label={`Download ${doc.name}`} onClick={() => download.mutate(doc)}>
                            <Download size={16} aria-hidden="true" />
                        </button>
                    </li>
                ))}
            </ul>}
        </section>
    );
}
