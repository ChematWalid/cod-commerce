import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { COMMENT_DELETE_PERMISSION_KEY, COMMENT_PERMISSION_KEY, ORDER_COMMENT_INPUT_TEST_ID } from '../constants';
import type { OrderCommentDto, OrderDetailDto } from '../dto';
import { useOrderWrite } from '../hooks/use-order-write';
import { formatDateTime } from '../model/format';
import { FIELD_ERROR_IDS } from '../model/forms';
import { useOrderComments } from '../queries';
import { addOrderComment, deleteOrderComment } from '../writes';
import { CardEmpty, CardError, CardSkeleton, SwitchingNotice } from './states';

interface CommentRowProps {
  readonly comment: OrderCommentDto;
  readonly author: string | undefined;
  readonly canDelete: boolean;
  readonly onDelete: (commentId: string) => void;
}

function CommentRow({ comment, author, canDelete, onDelete }: CommentRowProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="border-border grid gap-1 border-s ps-3">
      <p className="text-sm break-words whitespace-pre-wrap text-pretty">
        <bdi>{comment.body}</bdi>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">
          {author === undefined ? i18n._('order-ops.detail-comment-staff') : <bdi>{author}</bdi>}
          {' · '}
          {formatDateTime(comment.createdAt, i18n.locale)}
        </span>
        {canDelete && (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            onClick={() => {
              onDelete(comment.id);
            }}
          >
            {i18n._('order-ops.detail-comment-delete')}
          </Button>
        )}
      </div>
    </li>
  );
}

interface CommentFormProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
}

interface CommentBoxProps {
  readonly body: string;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly onChange: (body: string) => void;
}

/** The labelled text box, with its error linked to it. */
function CommentBox({ body, empty, disabled, onChange }: CommentBoxProps): ReactNode {
  const { i18n } = useLingui();
  const inputId = useId();
  const errorId = useId();
  return (
    <>
      <Label htmlFor={inputId}>{i18n._('order-ops.detail-comment-label')}</Label>
      <Textarea
        id={inputId}
        data-testid={ORDER_COMMENT_INPUT_TEST_ID}
        value={body}
        disabled={disabled}
        aria-invalid={empty || undefined}
        aria-describedby={empty ? errorId : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {empty && (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {i18n._(FIELD_ERROR_IDS.body)}
        </p>
      )}
    </>
  );
}

/** The box that adds a comment; the server checks the permission and the limit again. */
function CommentForm({ scope, orderId }: CommentFormProps): ReactNode {
  const { i18n } = useLingui();
  const [body, setBody] = useState('');
  const [empty, setEmpty] = useState(false);
  const add = useOrderWrite({
    write: (text: string) => addOrderComment(scope, orderId, text),
    doneId: 'order-ops.detail-comment-added',
    onDone: () => {
      setBody('');
    },
  });
  return (
    <form
      noValidate
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = body.trim();
        setEmpty(text === '');
        if (text !== '') add.mutate(text);
      }}
    >
      <CommentBox body={body} empty={empty} disabled={add.isPending} onChange={setBody} />
      <div>
        <Button type="submit" className="min-h-11" disabled={add.isPending} aria-busy={add.isPending}>
          {i18n._('order-ops.detail-comment-add')}
        </Button>
      </div>
    </form>
  );
}

interface CommentsCardProps {
  readonly scope: StoreScope | null;
  readonly order: OrderDetailDto;
}

/** The staff's internal comments on the order, with the box to add one for those who may. */
export function CommentsCard({ scope, order }: CommentsCardProps): ReactNode {
  const comments = useOrderComments(scope, order.id);
  const held = useHeldPermissions(scope);
  const remove = useOrderWrite({
    write: (commentId: string) => deleteOrderComment(scope, order.id, commentId),
    doneId: 'order-ops.detail-comment-deleted',
  });
  if (scope === null) return <SwitchingNotice />;
  if (comments.isError && comments.data === undefined) {
    return (
      <CardError
        onRetry={() => {
          void comments.refetch();
        }}
      />
    );
  }
  if (comments.data === undefined) return <CardSkeleton />;
  return (
    <div className="grid gap-4">
      {comments.data.length === 0 ? (
        <CardEmpty messageId="order-ops.detail-comments-empty" />
      ) : (
        <ul className="grid gap-3">
          {comments.data.map((comment) => (
            <CommentRow
              key={comment.id}
              comment={comment}
              author={order.people.find((person) => person.id === comment.authorId)?.name}
              canDelete={held.has(COMMENT_DELETE_PERMISSION_KEY) && !remove.isPending}
              onDelete={remove.mutate}
            />
          ))}
        </ul>
      )}
      {held.has(COMMENT_PERMISSION_KEY) && <CommentForm scope={scope} orderId={order.id} />}
    </div>
  );
}
