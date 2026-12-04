-- Seed the 15 district headings from the approved project requirements.
-- Janpads and villages will be imported only after source PDF/Excel verification.
insert into public.districts (name, sort_order, source_pdf_heading) values
('Anuppur',1,'Anuppur'),('Dindori',2,'Dindori'),('Mandla',3,'Mandla'),
('Seoni',4,'Seoni'),('Jabalpur',5,'Jabalpur'),('Narsinghpur',6,'Narsinghpur'),
('Raisen',7,'Raisen'),('Narmadapuram',8,'Narmadapuram'),('Sehore',9,'Sehore'),
('Harda',10,'Harda'),('Dewas',11,'Dewas'),('Khandwa',12,'Khandwa'),
('Khargone',13,'Khargone'),('Dhar',14,'Dhar'),('Barwani',15,'Barwani')
on conflict (name) do nothing;

create or replace function public.create_default_village_tasks()
returns trigger language plpgsql set search_path = public as $$
begin
  insert into public.village_tasks (village_id, task_type)
  values (new.id,'biodiversity_form'),(new.id,'form_photos_drive'),
         (new.id,'hard_copy_office'),(new.id,'bmc_form_drive')
  on conflict (village_id, task_type) do nothing;
  return new;
end;
$$;
create trigger villages_create_default_tasks after insert on public.villages
for each row execute function public.create_default_village_tasks();
