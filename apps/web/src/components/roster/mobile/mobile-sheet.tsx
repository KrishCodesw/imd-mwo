"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import styles from "./mobile-roster.module.css";

type MobileSheetProps = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  fullHeight?: boolean;
};

export function MobileSheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
  fullHeight = false,
}: MobileSheetProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div
      className={styles.sheetBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`${styles.sheet} ${fullHeight ? styles.sheetFull : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={styles.sheetHeader}>
          <div>
            <h2 className={styles.sheetTitle} id={titleId}>
              {title}
            </h2>
            {subtitle ? (
              <p className={styles.sheetSubtitle}>{subtitle}</p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.sheetClose}
            aria-label="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <div className={styles.sheetBody}>{children}</div>

        {footer ? <div className={styles.sheetFooter}>{footer}</div> : null}
      </section>
    </div>
  );
}
