-- Recognize the current member portal training label without altering booking policies.
CREATE OR REPLACE FUNCTION private.session_label_category(p_session_label text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO ''
AS $function$
begin
  case trim(coalesce(p_session_label,''))
    when 'Strength & Conditioning' then return 'fitness';
    when 'Strength Training' then return 'fitness';
    when 'Weight Training' then return 'fitness';
    when 'Boxing' then return 'fitness';
    when 'Conditioning' then return 'fitness';
    when 'Cardio' then return 'fitness';
    when 'Group Fitness' then return 'fitness';
    when 'Pilates Group' then return 'pilates_group';
    when 'Pilates 1-on-1' then return 'pilates_1on1';
    else raise exception 'Unknown session label: %', p_session_label;
  end case;
end;
$function$;
