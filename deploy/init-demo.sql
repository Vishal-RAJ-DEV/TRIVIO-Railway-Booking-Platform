\getenv admin_password ADMIN_PASSWORD
CREATE ROLE demo_admin LOGIN PASSWORD :'admin_password';
CREATE DATABASE admin_service_database OWNER demo_admin;
REVOKE CONNECT ON DATABASE admin_service_database FROM PUBLIC;
GRANT CONNECT ON DATABASE admin_service_database TO demo_admin;

\getenv booking_password BOOKING_PASSWORD
CREATE ROLE demo_booking LOGIN PASSWORD :'booking_password';
CREATE DATABASE booking_service_database OWNER demo_booking;
REVOKE CONNECT ON DATABASE booking_service_database FROM PUBLIC;
GRANT CONNECT ON DATABASE booking_service_database TO demo_booking;

\getenv inventory_password INVENTORY_PASSWORD
CREATE ROLE demo_inventory LOGIN PASSWORD :'inventory_password';
CREATE DATABASE inventory_service_database OWNER demo_inventory;
REVOKE CONNECT ON DATABASE inventory_service_database FROM PUBLIC;
GRANT CONNECT ON DATABASE inventory_service_database TO demo_inventory;

\getenv payment_password PAYMENT_PASSWORD
CREATE ROLE demo_payment LOGIN PASSWORD :'payment_password';
CREATE DATABASE payment_service_database OWNER demo_payment;
REVOKE CONNECT ON DATABASE payment_service_database FROM PUBLIC;
GRANT CONNECT ON DATABASE payment_service_database TO demo_payment;

\getenv user_password USER_PASSWORD
CREATE ROLE demo_user LOGIN PASSWORD :'user_password';
CREATE DATABASE user_service_database OWNER demo_user;
REVOKE CONNECT ON DATABASE user_service_database FROM PUBLIC;
GRANT CONNECT ON DATABASE user_service_database TO demo_user;
