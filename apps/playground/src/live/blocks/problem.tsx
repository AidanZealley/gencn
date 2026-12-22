/** Why a control's last change didn't work, right under it. */
export const Problem = ({ children }: { children?: string }) =>
  children ? (
    <p role="alert" className="text-xs text-destructive">
      {children}
    </p>
  ) : null
