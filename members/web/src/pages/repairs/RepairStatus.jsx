import { STATUS_LABELS } from "./format";

export const RepairStatus = ({ status }) => <span className={`chip repair-${status}`}>{STATUS_LABELS[status]}</span>;
