INSERT INTO staff(id,name,email,role,active) VALUES
 ('admin','Demo Admin','admin@example.invalid','ADMIN',true),
 ('mentor','Demo Mentor','mentor@example.invalid','TUTOR',true),
 ('inactive','Former Tutor','former@example.invalid','TUTOR',false) ON CONFLICT DO NOTHING;
INSERT INTO categories(id,name,sort_order) VALUES ('subjects','Subjects',1),('cet','CET',2),('hset','HSET',3),('general','General',4) ON CONFLICT DO NOTHING;
INSERT INTO offerings(id,category_id,name,hourly_rate,active) VALUES
 ('math','subjects','Algebra',500.50,true),('english','subjects','English',450,true),
 ('college','cet','College entrance review',600,true),('high','hset','High school review',550,true),
 ('help','general','Homework help',400,true),('old','general','Archived',300,false) ON CONFLICT DO NOTHING;
INSERT INTO branches(id,name,address,capacity) VALUES ('north','Demo North','1 Sample Street',2),('south','Demo South','2 Sample Street',1) ON CONFLICT DO NOTHING;
INSERT INTO students(id,first_name,last_name,email,phone,grade_level,is_minor,consent_at)
 VALUES ('learner','Sample','Learner','student@example.invalid','0000000000','College',false,now()) ON CONFLICT DO NOTHING;
INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,branch_id,purchased_minutes,cadence,start_date,status,tutor_id,assigned_at,payment_confirmed_at,payment_confirmed_by_id,payment_amount)
 VALUES ('new','DEMO-1','learner','IN_PERSON','north',90,'BIWEEKLY',current_date,'SUBMITTED',null,null,null,null,null),
 ('assigned','DEMO-2','learner','ONLINE',null,150,'WEEKLY',current_date-7,'ASSIGNED','mentor',now(),now(),'admin',1251.25) ON CONFLICT DO NOTHING;
INSERT INTO enrollment_offerings VALUES ('new','help'),('assigned','english'),('assigned','math') ON CONFLICT DO NOTHING;
INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute) VALUES ('new',1,600,690) ON CONFLICT DO NOTHING;
INSERT INTO sessions(id,enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,source,cancelled_at,charged_minutes)
 VALUES ('finished','assigned','mentor',now()-interval '2 hours',now()-interval '1 hour','Algebra','ONLINE','GENERATED',null,0),
 ('returned','assigned','mentor',now()-interval '4 hours',now()-interval '3 hours','English','ONLINE','GENERATED',now()-interval '200 minutes',30),
 ('future','assigned','mentor',now()+interval '1 day',now()+interval '24 hours 30 minutes','English','ONLINE','MAKEUP',null,0) ON CONFLICT DO NOTHING;
