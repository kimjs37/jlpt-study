export function Form({ busy, onSubmit, children, ...props }) {
  return <form {...props} aria-busy={busy} onSubmit={event => {
    event.preventDefault();
    if (!busy) onSubmit(event);
  }}>{children}</form>;
}

export function Button({ variant = "primary", type = "button", ...props }) {
  return <button type={type} className={variant} {...props} />;
}

export function Panel({ as: Element = "div", className = "", ...props }) {
  return <Element className={`panel ${className}`.trim()} {...props} />;
}

export function ValueList({ className, rowClass, items }) {
  return <div className={className}>
    {items.map(([label, value, id]) => <div className={rowClass} key={label}>
      <span>{label}</span><b id={id}>{value}</b>
    </div>)}
  </div>;
}

export function SelectionButtons({ items, selected, onSelect, variant, dataAttribute }) {
  return items.map(([value, label]) => <Button key={value}
    variant={variant + (selected === value ? " active" : "")}
    {...{ [dataAttribute]: value }} aria-pressed={selected === value}
    onClick={() => { if (selected !== value) onSelect(value); }}
  >{label}</Button>);
}
