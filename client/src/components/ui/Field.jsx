import cn from '../../lib/cn.js';

/** Label + input + inline error/hint. Works for inputs, selects and textareas via `as`. */
export default function Field({
  label,
  htmlFor,
  error,
  hint,
  as: Tag = 'input',
  className = '',
  inputClassName = '',
  children,
  ...props
}) {
  return (
    <div className={className}>
      {label ? (
        <label className="label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {Tag === 'input' || Tag === 'textarea' || Tag === 'select' ? (
        <Tag
          id={htmlFor}
          className={cn('input', error && 'input-error', Tag === 'textarea' && 'min-h-[92px] resize-y', inputClassName)}
          {...props}
        />
      ) : (
        <Tag className={cn('input', error && 'input-error', inputClassName)} {...props}>
          {children}
        </Tag>
      )}
      {error ? <p className="mt-1.5 text-xs font-medium text-danger">{error}</p> : null}
      {!error && hint ? <p className="mt-1.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}
