-- The supercommittee: checks review quality before the rebuttal, post-rebuttal reviews, and meta-reviews before the
-- final decision. Added to an existing plan after its other roles; a plan that already has the code keeps its own.
INSERT INTO roles (code, plan_id, name, description, color, sort)
SELECT 'SPC', p.id, 'Supercommittee',
       'Checks the quality of reviews before the rebuttal, of post-rebuttal reviews, and of meta-reviews before the final decision. Chosen and invited by the PC.',
       '#D55E00', (SELECT COALESCE(MAX(sort), -1) + 1 FROM roles WHERE plan_id = p.id)
FROM (SELECT id FROM plans ORDER BY id LIMIT 1) p
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = 'SPC');
