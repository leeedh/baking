'use client';

import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useAdminMutation } from '@/hooks/useAdminMutation';
import { moveItem } from '@/lib/course-page/reorder';
import type { AdminCategory } from '@/types';
import { ArrowDown, ArrowUp, Plus, Tags, Trash2 } from 'lucide-react';
import { useState } from 'react';

const INPUT =
  'w-full px-3 py-2 border border-brown-light rounded-lg text-xs bg-white text-brown ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const ICON_BTN =
  'w-9 h-9 grid place-items-center rounded-lg border border-brown-light bg-white text-brown-medium ' +
  'hover:border-terracotta hover:text-terracotta-deep disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed';
const SAVE_BTN =
  'min-h-9 px-3 rounded-lg bg-terracotta text-white text-xs font-bold hover:bg-terracotta-deep disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed';

const json = (method: string, body?: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

/** 운영자 대시보드의 강좌 카테고리 관리. 운영자 콘솔이라 문구는 한국어 리터럴이다. */
export default function CategoryManager({ categories }: { categories: AdminCategory[] }) {
  const { busy, error, runMutation } = useAdminMutation();
  const [nameKo, setNameKo] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [pendingDelete, setPendingDelete] = useState<AdminCategory | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await runMutation(
      () => fetch('/api/admin/categories', json('POST', { nameKo, nameEn })),
      { successMessage: '카테고리를 추가했습니다.' },
    );
    if (!ok) return;
    setNameKo('');
    setNameEn('');
  };

  const move = (from: number, to: number) => {
    const ids = moveItem(categories, from, to).map((c) => c.id);
    void runMutation(() => fetch('/api/admin/categories', json('PUT', { ids })), {
      successMessage: '카테고리 순서를 저장했습니다.',
    });
  };

  const remove = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    await runMutation(() => fetch(`/api/admin/categories/${target.id}`, json('DELETE')), {
      successMessage: '카테고리를 삭제했습니다.',
    });
  };

  return (
    <div className="mt-10 bg-white rounded-2xl border border-brown-light shadow-sm overflow-hidden">
      <div className="p-6 bg-cream/40 border-b border-brown-light">
        <h3 className="font-serif text-base font-bold text-brown flex items-center gap-1.5">
          <Tags size={16} className="text-terracotta" aria-hidden /> 카테고리 관리
        </h3>
        <p className="text-[11px] text-brown-medium mt-0.5">
          이름을 바꾸면 그 카테고리의 클래스도 함께 바뀝니다. 사용 중인 카테고리는 삭제할 수
          없습니다.
        </p>
      </div>

      <div className="p-6 space-y-3">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-terracotta/30 bg-terracotta/10 px-4 py-3 text-xs font-semibold text-terracotta-deep"
          >
            {error}
          </div>
        )}

        <ol className="space-y-2">
          {categories.map((c, i) => (
            <CategoryRow
              // 저장 뒤 새 값이 오면 입력 상태를 다시 잡는다.
              key={`${c.id}:${c.nameKo}:${c.nameEn}`}
              category={c}
              busy={busy}
              onSave={(next) =>
                runMutation(() => fetch(`/api/admin/categories/${c.id}`, json('PATCH', next)), {
                  successMessage: '카테고리를 저장했습니다.',
                })
              }
              onUp={i > 0 ? () => move(i, i - 1) : undefined}
              onDown={i < categories.length - 1 ? () => move(i, i + 1) : undefined}
              onDelete={() => setPendingDelete(c)}
            />
          ))}
        </ol>

        <form onSubmit={add} className="flex flex-wrap gap-2 items-center pt-2">
          <input
            className={`${INPUT} flex-[1_1_180px]`}
            aria-label="새 카테고리 이름(한국어)"
            placeholder="새 카테고리 (한국어)"
            value={nameKo}
            maxLength={80}
            required
            onChange={(e) => setNameKo(e.target.value)}
          />
          <input
            className={`${INPUT} flex-[1_1_180px]`}
            aria-label="새 카테고리 이름(English)"
            placeholder="English (선택)"
            value={nameEn}
            maxLength={80}
            onChange={(e) => setNameEn(e.target.value)}
          />
          <button type="submit" disabled={busy || !nameKo.trim()} className={SAVE_BTN}>
            <Plus size={13} aria-hidden className="inline mr-1" />
            추가
          </button>
        </form>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onCancel={() => setPendingDelete(null)}
        destructive
        onConfirm={() => void remove()}
        title="카테고리를 삭제할까요?"
        description={`‘${pendingDelete?.nameKo ?? ''}’ 카테고리를 삭제합니다.`}
        confirmLabel="삭제"
      />
    </div>
  );
}

function CategoryRow({
  category,
  busy,
  onSave,
  onUp,
  onDown,
  onDelete,
}: {
  category: AdminCategory;
  busy: boolean;
  onSave: (next: { nameKo: string; nameEn: string }) => void;
  onUp?: () => void;
  onDown?: () => void;
  onDelete: () => void;
}) {
  const [nameKo, setNameKo] = useState(category.nameKo);
  const [nameEn, setNameEn] = useState(category.nameEn);
  const changed = nameKo !== category.nameKo || nameEn !== category.nameEn;

  return (
    <li className="flex flex-wrap gap-2 items-center rounded-xl border border-brown-light p-2.5">
      <input
        className={`${INPUT} flex-[1_1_180px]`}
        aria-label={`${category.nameKo} 이름(한국어)`}
        value={nameKo}
        maxLength={80}
        onChange={(e) => setNameKo(e.target.value)}
      />
      <input
        className={`${INPUT} flex-[1_1_180px]`}
        aria-label={`${category.nameKo} 이름(English)`}
        placeholder="English (비우면 한국어로 표시)"
        value={nameEn}
        maxLength={80}
        onChange={(e) => setNameEn(e.target.value)}
      />
      <span className="text-[11px] text-brown-medium whitespace-nowrap">
        클래스 {category.courseCount}개
      </span>
      <button
        type="button"
        className={SAVE_BTN}
        disabled={busy || !changed || !nameKo.trim()}
        onClick={() => onSave({ nameKo, nameEn })}
      >
        저장
      </button>
      <button
        type="button"
        className={ICON_BTN}
        aria-label={`${category.nameKo} 위로 이동`}
        disabled={busy || !onUp}
        onClick={onUp}
      >
        <ArrowUp size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={ICON_BTN}
        aria-label={`${category.nameKo} 아래로 이동`}
        disabled={busy || !onDown}
        onClick={onDown}
      >
        <ArrowDown size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={ICON_BTN}
        aria-label={`${category.nameKo} 삭제`}
        title={category.courseCount > 0 ? '사용 중인 카테고리는 삭제할 수 없습니다' : undefined}
        disabled={busy || category.courseCount > 0}
        onClick={onDelete}
      >
        <Trash2 size={14} aria-hidden />
      </button>
    </li>
  );
}
