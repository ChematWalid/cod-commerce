import type { UpdateMemberInput } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, toast } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { LOADING_MESSAGE_ID, MEMBERS_QUERY_KEY } from '../constants';
import type { TeamMemberDto } from '../dto';
import { useGrantOptions } from '../hooks/use-grant-options';
import { editErrorsOf, type MemberGrantDraft, memberUpdateInputOf } from '../invite-form-validation';
import { displayNameOf, type EditableFields, editableFieldsOf } from '../member-view-model';
import { updateMember } from '../queries';
import { ErrorAlert, FormFooter } from './form-footer';
import { GrantFields, SalaryField } from './grant-fields';

interface EditMemberDialogProps {
  readonly member: TeamMemberDto | null;
  readonly held: ReadonlySet<string>;
  readonly onClose: () => void;
}

const HIDDEN_SALARY_HINT_ID = 'team.salary-hidden-hint';

const salaryTextOf = (member: TeamMemberDto): string => (member.baseSalary === null ? '' : String(member.baseSalary));

function draftOf(member: TeamMemberDto, fields: EditableFields): MemberGrantDraft {
  return {
    roleIds: member.roles.map((role) => role.id),
    storeAccess: member.storeAccess,
    storeIds: member.storeIds,
    baseSalary: fields.salary ? salaryTextOf(member) : null,
    commissionConfigIds: member.commissionConfigIds,
  };
}

function useUpdate(memberId: string, onClose: () => void) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateMemberInput) => updateMember(memberId, input),
    onSuccess: async () => {
      toast.success(i18n._('team.saved'));
      await queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
      onClose();
    },
  });
}

function useEditDraft(member: TeamMemberDto, fields: EditableFields) {
  const [initial] = useState(() => draftOf(member, fields));
  const [draft, setDraft] = useState(initial);
  const patch = (change: Partial<MemberGrantDraft>): void => {
    setDraft({ ...draft, ...change });
  };
  return { draft, errors: editErrorsOf(initial, draft), input: memberUpdateInputOf(initial, draft), patch };
}

function EditForm({ member, held, onClose }: EditMemberDialogProps & { readonly member: TeamMemberDto }): ReactNode {
  const { i18n } = useLingui();
  const fields = editableFieldsOf(held);
  const { draft, errors, input, patch } = useEditDraft(member, fields);
  const grant = useGrantOptions(fields.grant, held);
  const update = useUpdate(member.id, onClose);
  const salaryHintId = member.baseSalary === null ? HIDDEN_SALARY_HINT_ID : undefined;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{i18n._('team.edit-title', { name: displayNameOf(member) })}</DialogTitle>
      </DialogHeader>
      <div className="cod-dialog-scroll-body grid gap-4">
        {grant.loading && <p>{i18n._(LOADING_MESSAGE_ID)}</p>}
        {fields.grant ? (
          <GrantFields
            draft={draft}
            errors={errors}
            options={grant.options}
            salaryHintId={salaryHintId}
            onChange={patch}
          />
        ) : (
          <SalaryField draft={draft} errors={errors} hintId={salaryHintId} onChange={patch} />
        )}
      </div>
      <ErrorAlert error={update.error ?? grant.error} />
      <FormFooter
        submitId="team.save"
        disabled={input === null || update.isPending}
        onCancel={onClose}
        onSubmit={() => {
          if (input !== null) update.mutate(input);
        }}
      />
    </>
  );
}

export function EditMemberDialog({ member, held, onClose }: EditMemberDialogProps): ReactNode {
  return (
    <Dialog
      open={member !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="cod-dialog-scroll sm:max-w-lg">
        {member !== null && <EditForm key={member.id} member={member} held={held} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
