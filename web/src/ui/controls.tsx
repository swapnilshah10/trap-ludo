import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { sound } from '../board';
import { t } from '../i18n';
import { CloseIcon } from './art/icons';

// gold: the one next action of a screen. red: something that cannot be undone.
type Fill = 'gold' | 'red' | 'paper';
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { fill?: Fill };

export const Button = ({ fill = 'paper', className = '', onClick, ...rest }: ButtonProps) => (
  <button
    type="button"
    className={`btn btn-${fill} ${className}`}
    onClick={(e) => { sound.tap(); onClick?.(e); }}
    data-autofocus={rest.autoFocus || undefined}
    {...rest}
  />
);

export const IconButton = ({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest} />
);

interface ChoiceProps<T> { legend: string; value: T; options: { value: T; label: string; lang?: string }[]; onChange: (v: T) => void }

// A row of real radio buttons, so arrow keys and screen readers work.
export function Choice<T extends string | number>({ legend, value, options, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="choice-row">
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'on' : ''}>
            <input
              type="radio"
              name={legend}
              checked={o.value === value}
              onChange={() => { sound.tap(); onChange(o.value); }}
            />
            <span lang={o.lang}>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface SwitchProps { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }

export const Switch = ({ label, note, on, onChange }: SwitchProps) => (
  <label className="switch">
    <span>{label}{note && <small>{note}</small>}</span>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

export const NAME_LENGTH = 16;

interface NameFieldProps { label: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }

export const NameField = ({ label, value, onChange, placeholder, autoFocus }: NameFieldProps) => (
  <label className="field">
    <span>{label}</span>
    <input
      type="text"
      value={value}
      maxLength={NAME_LENGTH}
      placeholder={placeholder}
      autoFocus={autoFocus}
      data-autofocus={autoFocus || undefined}
      autoComplete="nickname"
      autoCapitalize="words"
      spellCheck={false}
      enterKeyHint="done"
      onChange={(e) => onChange(e.target.value)}
    />
  </label>
);

interface DialogProps { title: string; onClose: () => void; children: ReactNode; className?: string }

// The native modal dialog traps focus, closes on Escape and gives focus back.
export function Dialog({ title, onClose, children, className = '' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    // React's autoFocus comes before the dialog is open, so it has no effect here.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <IconButton label={t('Close')} onClick={onClose}><CloseIcon /></IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}
