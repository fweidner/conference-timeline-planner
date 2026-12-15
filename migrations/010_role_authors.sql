-- The authors: they submit and prepare the camera-ready versions. Added to an existing plan after its other roles;
-- a plan that already has the code keeps its own.
INSERT INTO roles (code, plan_id, name, description, color, sort)
SELECT 'AUT', p.id, 'Authors',
       'Submit abstracts and papers, and prepare the camera-ready versions. Not part of the committee.',
       '#882255', (SELECT COALESCE(MAX(sort), -1) + 1 FROM roles WHERE plan_id = p.id)
FROM (SELECT id FROM plans ORDER BY id LIMIT 1) p
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AUT');
