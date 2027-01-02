import { useState } from 'react';

interface Forgetful {
  readonly forgetError: () => void;
}

export function useForm<Form extends object>(first: () => Form) {
  const [form, setForm] = useState(first);
  const [isAsked, setIsAsked] = useState(false);
  const changeWith =
    ({ forgetError }: Forgetful) =>
    (change: Partial<Form>): void => {
      setForm((last) => ({ ...last, ...change }));
      forgetError();
    };
  const submitWith = (problems: object, save: () => void) => (): void => {
    setIsAsked(true);
    if (Object.keys(problems).length === 0) save();
  };
  const shown = <Problems extends object>(problems: Problems): Partial<Problems> => (isAsked ? problems : {});
  return { form, changeWith, submitWith, shown };
}
