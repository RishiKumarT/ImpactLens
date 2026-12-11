const meshCycles = [['Service A', 'Service B', 'Service C'], ['Service D', 'Service E']];

export const demoExpectations = [
  {
    components: ['Web Frontend:FRONTEND:HIGH', 'API Gateway:API_GATEWAY:CRITICAL',
      'Authentication Service:MICROSERVICE:CRITICAL', 'Order Service:MICROSERVICE:HIGH',
      'Payment Service:MICROSERVICE:CRITICAL', 'Inventory Service:MICROSERVICE:HIGH',
      'Notification Service:MICROSERVICE:MEDIUM', 'PostgreSQL:DATABASE:CRITICAL', 'Redis:CACHE:HIGH',
      'RabbitMQ:MESSAGE_QUEUE:HIGH', 'Stripe API:EXTERNAL_API:CRITICAL', 'Analytics Service:MICROSERVICE:LOW'],
    arrows: [{ from: 'Web Frontend', to: ['API Gateway'] },
      { from: 'API Gateway', to: ['Authentication Service', 'Order Service', 'Payment Service', 'Inventory Service'] },
      { from: 'Authentication Service', to: ['PostgreSQL', 'Redis'] },
      { from: 'Order Service', to: ['PostgreSQL', 'Inventory Service', 'Payment Service', 'RabbitMQ'] },
      { from: 'Payment Service', to: ['Stripe API', 'PostgreSQL'] },
      { from: 'Inventory Service', to: ['PostgreSQL', 'Redis'] }, { from: 'Notification Service', to: ['RabbitMQ'] }],
    cycles: [],
    reports: [
      { selected: 'PostgreSQL', direct: ['Authentication Service', 'Order Service', 'Payment Service', 'Inventory Service'],
        indirect: ['API Gateway', 'Web Frontend'], critical: ['Authentication Service', 'Payment Service', 'API Gateway'],
        percentage: 6 / 11 * 100, cycles: [], path: ['PostgreSQL', 'Authentication Service', 'API Gateway', 'Web Frontend'] },
      { selected: 'Analytics Service', direct: [], indirect: [], critical: [], percentage: 0, cycles: [] },
    ],
  },
  {
    components: ['API Gateway:API_GATEWAY:CRITICAL', 'Service A:MICROSERVICE:HIGH', 'Service B:MICROSERVICE:CRITICAL',
      'Service C:MICROSERVICE:MEDIUM', 'Service D:MICROSERVICE:HIGH', 'Service E:MICROSERVICE:CRITICAL',
      'Shared Database:DATABASE:CRITICAL', 'Analytics Service:MICROSERVICE:LOW'],
    arrows: [{ from: 'API Gateway', to: ['Service A', 'Service D'] }, { from: 'Service A', to: ['Service B'] },
      { from: 'Service B', to: ['Service C'] }, { from: 'Service C', to: ['Service A'] },
      { from: 'Service D', to: ['Service E'] }, { from: 'Service E', to: ['Service D'] },
      { from: 'Service B', to: ['Shared Database'] }, { from: 'Service E', to: ['Shared Database'] }],
    cycles: meshCycles,
    reports: [
      { selected: 'Service A', direct: ['API Gateway', 'Service C'], indirect: ['Service B'],
        critical: ['API Gateway', 'Service B'], percentage: 3 / 7 * 100, cycles: [meshCycles[0]] },
      { selected: 'Shared Database', direct: ['Service B', 'Service E'], indirect: ['Service A', 'Service D', 'API Gateway', 'Service C'],
        critical: ['Service B', 'Service E', 'API Gateway'], percentage: 6 / 7 * 100, cycles: meshCycles },
    ],
  },
];
