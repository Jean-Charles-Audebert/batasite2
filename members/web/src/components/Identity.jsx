/**
 * Avatar (photo ou initiales, toujours visible) et badges des rôles et commissions.
 */
const initials = (member) => {
  const source = member.nickname || `${member.firstName} ${member.lastName}`;
  return source
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
};

export const Avatar = ({ member, size = 48 }) => (
  <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
    {member.avatarPath ? <img src={member.avatarPath} alt="" /> : initials(member)}
  </span>
);

// Badge d'un rôle ou d'une commission : plein, ou en contour pour un suppléant.
// `compact` : pastille seule (trombinoscope)
export const Badge = ({ label, color, level, compact = false }) => {
  const suppleant = level === "suppleant";
  const text = suppleant ? `${label} (suppléant)` : label;
  return (
    <span
      className={`badge ${compact ? "badge-compact" : ""} ${suppleant ? "badge-suppleant" : ""}`}
      style={{ "--badge-color": color || "#444" }}
      title={text}
    >
      <span aria-hidden="true">{compact ? label.replace(/^Com' /, "").charAt(0) : label}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
};

export const MemberBadges = ({ member, compact = false }) => (
  <span className="badges">
    {member.roles
      .filter((r) => r.badge.visible !== false)
      .map((r) => (
      <Badge key={`r-${r.key}`} label={r.label} color={r.badge.color} compact={compact} />
    ))}
    {member.commissions.map((c) => (
      <Badge
        key={`c-${c.key}`}
        label={`Com' ${c.label}`}
        color={c.badge.color}
        level={c.level}
        compact={compact}
      />
    ))}
  </span>
);
