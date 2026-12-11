-- Une facture émise est définitive : elle ne se supprime jamais (elle s'annule en gardant son numéro),
-- et ses lignes, son numéro et ses montants ne changent plus.
CREATE FUNCTION invoices_are_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Une facture émise est définitive' USING ERRCODE = 'check_violation';
END $$;

CREATE TRIGGER invoices_no_delete BEFORE DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION invoices_are_final();
CREATE TRIGGER invoice_lines_final BEFORE UPDATE OR DELETE ON invoice_lines FOR EACH ROW EXECUTE FUNCTION invoices_are_final();
CREATE TRIGGER invoices_fixed_content BEFORE UPDATE OF number, client_id, title, event_day, place, issued_on, due_on ON invoices
  FOR EACH ROW EXECUTE FUNCTION invoices_are_final();
