// Components in the Transat app's style (transat-app/src/components/common): rounded cards with a 1.5 px border,
// orange buttons, 48 px inputs.
import type {ButtonHTMLAttributes, InputHTMLAttributes, ReactNode} from "react";

export function cn(...classes: (string | false | null | undefined)[]): string {
    return classes.filter(Boolean).join(" ");
}

type Variant = "default" | "secondary" | "destructive" | "ghost" | "link";
type Size = "sm" | "default" | "lg";

const VARIANTS: Record<Variant, string> = {
    default: "bg-primary text-white hover:bg-primary-hover",
    secondary: "bg-primary/25 text-primary hover:bg-primary/35",
    destructive: "bg-destructive text-white hover:brightness-110",
    ghost: "bg-line/70 text-text hover:bg-line",
    link: "bg-transparent text-primary hover:underline px-0",
};

const SIZES: Record<Size, string> = {
    sm: "h-8 px-2.5 text-sm gap-1.5",
    default: "h-10 px-4 gap-2",
    lg: "h-12 px-5 text-base gap-2",
};

export function Button({variant = "default", size = "default", className, loading, children, disabled, ...rest}:
                       ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
    return (
        <button
            type="button"
            {...rest}
            disabled={disabled || loading}
            className={cn("inline-flex items-center justify-center rounded-lg font-semibold whitespace-nowrap transition-colors",
                "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer", VARIANTS[variant], SIZES[size], className)}
        >
            {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"/>}
            {children}
        </button>
    );
}

export function IconButton({label, active, className, children, ...rest}:
                           ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            {...rest}
            className={cn("inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer",
                "disabled:opacity-35 disabled:cursor-not-allowed",
                active ? "bg-primary/25 text-primary" : "text-text hover:bg-line/70", className)}
        >
            {children}
        </button>
    );
}

export function Card({className, children}: { className?: string; children: ReactNode }) {
    return <div className={cn("rounded-xl border-[1.5px] border-line bg-card px-6 py-4", className)}>{children}</div>;
}

export function Input({label, className, ...rest}: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
    const input = (
        <input
            {...rest}
            className={cn("h-12 w-full rounded-lg bg-input px-4 text-text placeholder:text-tertiary outline-none",
                "border border-transparent focus:border-primary", className)}
        />
    );
    if (!label) return input;
    return (
        <label className="flex flex-col gap-1.5">
            <span className="text-sm text-muted">{label}</span>
            {input}
        </label>
    );
}

export function Badge({children, tone = "primary"}: { children: ReactNode; tone?: "primary" | "muted" | "success" }) {
    const tones = {
        primary: "bg-primary/20 text-primary",
        muted: "bg-line/70 text-muted",
        success: "bg-success/20 text-success",
    };
    return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function Logo() {
    return (
        <a href="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="" className="h-8 w-8 rounded-lg object-contain"/>
            <span className="leading-tight">
                <span className="block text-base font-bold">Transat</span>
                <span className="block text-xs text-muted">Studio photobooth</span>
            </span>
        </a>
    );
}

export function Spinner({className}: { className?: string }) {
    return <span className={cn("inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent", className)}/>;
}

export function Modal({open, onClose, title, children, wide}:
                      { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onMouseDown={onClose}>
            <div
                role="dialog"
                aria-label={title}
                className={cn("max-h-[90vh] w-full overflow-auto rounded-xl border-[1.5px] border-line bg-card p-6", wide ? "max-w-3xl" : "max-w-md")}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <h2 className="text-lg font-bold">{title}</h2>
                <div className="mt-4">{children}</div>
            </div>
        </div>
    );
}
