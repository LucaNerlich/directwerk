'use client'

import {
    Children,
    isValidElement,
    type ChangeEvent,
    type ReactElement,
    type ReactNode,
    type SelectHTMLAttributes,
} from 'react'

type OptionElement = ReactElement<
    SelectHTMLAttributes<HTMLOptionElement> & {value?: string | number}
>

interface SelectControlProps {
    children: ReactNode
    className?: string
    value?: string | number
    defaultValue?: string | number
    disabled?: boolean
    id?: string
    name?: string
    required?: boolean
    onChange?: (event: ChangeEvent<HTMLSelectElement>) => void
    'aria-describedby'?: string
    'aria-label'?: string
}

export default function SelectControl({
    children,
    className,
    defaultValue,
    disabled,
    id,
    name,
    onChange,
    required,
    value,
    'aria-describedby': ariaDescribedBy,
    'aria-label': ariaLabel,
}: SelectControlProps): React.JSX.Element {
    const options = Children.toArray(children).filter(
        (child): child is OptionElement => isValidElement(child) && child.type === 'option',
    )
    return (
        <select
            aria-describedby={ariaDescribedBy}
            aria-label={ariaLabel}
            className={className ? `dw-select ${className}` : 'dw-select'}
            defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
            disabled={disabled}
            id={id}
            name={name}
            onChange={onChange}
            required={required}
            value={value === undefined ? undefined : String(value)}
        >
            {options.map((option, index) => (
                <option
                    disabled={option.props.disabled}
                    key={`${String(option.props.value ?? '')}-${index}`}
                    value={option.props.value}
                >
                    {option.props.children}
                </option>
            ))}
        </select>
    )
}
